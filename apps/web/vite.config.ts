import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Las pruebas de Playwright levantan otro Vite sobre el mismo código.
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['.ts.net'],
    // Sin `xfwd`: las cabeceras X-Forwarded-* de Tailscale pasan intactas.
    proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://api:3000' },
  },
  test: { name: 'web', environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
