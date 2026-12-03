import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { BASE_PATH } from './site.config.mjs';

// index.html and encrypt.html are both Pages entries. Dev and dist use base /Credit/.
export default defineConfig({
  base: BASE_PATH,
  appType: 'mpa',
  build: {
    sourcemap: false,
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        encrypt: resolve(import.meta.dirname, 'encrypt.html'),
      },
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
