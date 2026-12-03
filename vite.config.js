import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { BASE_PATH } from './site.config.mjs';

// encrypt.html is not a build input, so it is served in dev and omitted from dist/.
export default defineConfig({
  base: BASE_PATH,
  appType: 'mpa',
  build: {
    sourcemap: false,
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'index.html'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 47321,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 47322,
    strictPort: true,
  },
});
