import { defineConfig } from 'vite';
export default defineConfig({
  base: './', // caminhos relativos: funciona em Cloudflare Pages, itch.io e GitHub Pages
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, rollupOptions: { output: { manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : id.includes('rapier') ? 'rapier' : undefined) } } },
  server: { port: 5173 },
});
