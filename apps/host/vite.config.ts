import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Builds the TV app (and the landing page) into the party worker's static assets.
export default defineConfig({
  build: {
    outDir: resolve(import.meta.dirname, '../../workers/party/public'),
    emptyOutDir: false,
    rollupOptions: { input: { host: resolve(import.meta.dirname, 'host.html'), index: resolve(import.meta.dirname, 'index.html') } },
  },
});
