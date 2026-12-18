import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Dev server only: the attack lab saves ratings and notes straight into the repository. */
const labStore = (file = 'feedback/attacks.json'): Plugin => ({
  name: 'lab-store',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__lab', (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.method !== 'POST') {
        try { res.end(readFileSync(file, 'utf8')); } catch { res.end('{}'); }
        return;
      }
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        try {
          const data = JSON.parse(body);
          mkdirSync('feedback', { recursive: true });
          writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
          res.end('{"ok":true}');
        } catch (e) { res.statusCode = 400; res.end(JSON.stringify({ error: String(e) })); }
      });
    });
  },
});

/** Stamp of a production build: the commit on GitHub Actions, the build time elsewhere. See BUILD in src/config/net.ts. */
const build = (process.env.GITHUB_SHA?.slice(0, 7) || Date.now().toString(36));

export default defineConfig(({ command }) => {
  if (command === 'build') process.env.VITE_BUILD ||= build; // read like any VITE_ variable
  return config;
});

const config = {
  base: './', // relative, so it works on GitHub Pages sub-paths too
  plugins: [labStore()],
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  // Notes are written while the game runs: they must not reload the page.
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/feedback/**', '**/shots/**', '**/styles/**'] } },
};
