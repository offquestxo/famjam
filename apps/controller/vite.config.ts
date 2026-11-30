import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Builds the phone app into the party worker's static assets.
export default defineConfig({
  build: {
    outDir: resolve(import.meta.dirname, '../../workers/party/public'),
    emptyOutDir: false,
    rollupOptions: { input: { play: resolve(import.meta.dirname, 'play.html') } },
  },
});
