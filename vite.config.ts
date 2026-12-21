import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import moviesHandler from './api/movies';

/** Serves the Vercel /api/movies function locally during `vite` and `vite preview`. */
function localMoviesApiPlugin(): Plugin {
  const middleware = (req: Parameters<typeof moviesHandler>[0], res: Parameters<typeof moviesHandler>[1], next: () => void) => {
    moviesHandler(req, res).catch((err) => {
      console.error('Local /api/movies error:', err);
      next();
    });
  };
  return {
    name: 'local-movies-api',
    configureServer(server) {
      server.middlewares.use('/api/movies', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/movies', middleware);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localMoviesApiPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('firebase')) return 'firebase';
          if (id.includes('react-dom') || id.includes('react-router')) return 'react-vendor';
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true, // lets a phone on the same Wi-Fi open the dev site (QR upload)
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:5000',
        ws: true,
      },
    },
  },
});
