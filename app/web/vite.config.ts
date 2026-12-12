import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// In development the API runs on :8787 and Vite proxies to it, so cookies and
// the consent redirect stay on one origin.
const api = 'http://localhost:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': api, '/oauth': api, '/mcp': api, '/.well-known': api, '/health': api },
  },
});
