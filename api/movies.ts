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
