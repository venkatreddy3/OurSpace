import type { IncomingMessage, ServerResponse } from 'node:http';

export interface MovieHit {
  id: string;
  title: string;
  meta: string;
  desc: string;
  cover: string;
}

interface ImdbSuggestionItem {
  id?: string;
  l?: string;
  qid?: string;
  y?: number;
  s?: string;
  i?: { imageUrl?: string };
}

const KINDS: Record<string, string> = {
  movie: 'Movie',
  tvMovie: 'TV movie',
  tvSeries: 'Series',
  tvMiniSeries: 'Mini-series',
  tvSpecial: 'Special',
  short: 'Short',
};

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 60;
const ipHits = new Map<string, { count: number; resetAt: number }>();

const allowIp = (req: IncomingMessage): boolean => {
  const fwd = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  if (ipHits.size > 1000) {
    ipHits.forEach((v, k) => {
      if (v.resetAt <= now) ipHits.delete(k);
    });
  }
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  return ++entry.count <= RATE_MAX_REQ;
};

/** Queries IMDb's titles suggestion feed server-side (avoids browser CORS blocks). */
export async function searchImdbTitles(query: string, signal?: AbortSignal): Promise<MovieHit[]> {
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return [];

  const upstream = `https://v3.sg.media-imdb.com/suggestion/titles/x/${encodeURIComponent(q.toLowerCase())}.json`;
  const timeoutSignal = AbortSignal.timeout(8000);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  const res = await fetch(upstream, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'OurSpace/1.0',
    },
    signal: combinedSignal,
  });

  if (!res.ok) {
    throw new Error(`IMDb answered ${res.status}`);
  }

  const data = (await res.json()) as { d?: ImdbSuggestionItem[] };
  const items = Array.isArray(data.d) ? data.d : [];

  return items
    .filter((r): r is Required<Pick<ImdbSuggestionItem, 'id' | 'l' | 'qid'>> & ImdbSuggestionItem =>
      Boolean(r.id && String(r.id).startsWith('tt') && r.l && r.i?.imageUrl && r.qid && KINDS[r.qid])
    )
    .slice(0, 8)
    .map((r) => ({
      id: r.id,
      title: r.l,
      meta: `${KINDS[r.qid]}${r.y ? ` • ${r.y}` : ''}`,
      desc: r.s || '',
      cover: String(r.i?.imageUrl).replace(/\._V1_.*\.jpg$/, '._V1_UX400_.jpg'),
    }));
}

function sendJson(res: ServerResponse, status: number, body: unknown, cache = false) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cache) {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  if (!allowIp(req)) {
    sendJson(res, 429, { error: 'Too many requests. Slow down and try again.' });
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const q = url.searchParams.get('q') ?? '';
  if (q.trim().length < 2) {
    sendJson(res, 200, { hits: [] });
    return;
  }

  try {
    const hits = await searchImdbTitles(q);
    sendJson(res, 200, { hits }, true);
  } catch (err) {
    console.error('Movie search upstream error:', err);
    sendJson(res, 502, { error: 'Could not reach movie search' });
  }
}
