import { defineConfig } from 'vite';

// The dev server forwards /ws to the game server (npm run server, port 8787),
// so the game and its online connection share one address and port (5173).
// To let friends on the same Wi-Fi in, start with `npm run dev:lan`.
export default defineConfig({
  server: {
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
    },
  },
});
