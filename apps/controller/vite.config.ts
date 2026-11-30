import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Builds the phone app into the party worker's static assets.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, '../../workers/party/public'),
    emptyOutDir: false,
    rollupOptions: { input: { play: resolve(import.meta.dirname, 'play.html') } },
  },
});
