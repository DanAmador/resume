import { writeFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

/** Only in `npm run dev`: ?poster sends the picture that stands in for the crow while it loads. See src/poster.ts. */
const savePoster = {
  name: 'save-poster',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/save-poster', (request, response) => {
      const name = request.url === '/narrow' ? 'narrow' : 'wide';
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', async () => {
        await writeFile(new URL(`public/poster-${name}.webp`, import.meta.url), Buffer.concat(chunks));
        response.end('saved');
      });
    });
  },
};

export default defineConfig({
  // Relative URLs work on the custom domain and under github.io/resume alike.
  base: './',
  plugins: [savePoster],
  // Three.js alone is about 850 kB before gzip.
  build: {
    chunkSizeWarningLimit: 1000,
    rolldownOptions: { input: ['index.html', 'crow.html', 'privacy.html'] },
  },
});
