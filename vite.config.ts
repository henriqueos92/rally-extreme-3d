import { mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Só em desenvolvimento: grava em public/tracks/ as imagens dos cartões, fotografadas pelo próprio jogo (dev/world.html, função `card`). */
const cards = (): Plugin => ({
  name: 'cartoes', apply: 'serve',
  configureServer(s) {
    s.middlewares.use('/__card', (req, res) => {
      const id = new URL(req.url ?? '', 'http://x').searchParams.get('id') ?? ''; if (req.method !== 'POST' || !/^[a-z0-9-]+$/.test(id)) { res.statusCode = 400; res.end(); return; }
      const b: Buffer[] = []; req.on('data', (d: Buffer) => b.push(d)).on('end', () => { mkdirSync('public/tracks', { recursive: true }); const d = Buffer.concat(b); if (id.startsWith('shot-')) { mkdirSync('docs/uno', { recursive: true }); writeFileSync(`docs/uno/${id.slice(5)}.webp`, d); } else writeFileSync(`public/tracks/${id}.webp`, d); res.end(String(d.length)); });
    });
  },
});
export default defineConfig({
  base: './', // caminhos relativos: funciona em Cloudflare Pages, itch.io e GitHub Pages
  plugins: [cards()],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, rollupOptions: { output: { manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : id.includes('rapier') ? 'rapier' : undefined) } } },
  server: { port: 5173 },
});
