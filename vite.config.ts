import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs work on the custom domain and under github.io/resume alike.
  base: './',
  // Three.js alone is about 850 kB before gzip.
  build: { chunkSizeWarningLimit: 1000 },
});
