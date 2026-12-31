import { defineConfig } from 'astro/config';
// Todo sale en un index.html con rutas relativas: se puede arrastrar a Cloudflare o abrir en una vista previa.
export default defineConfig({
  site: 'https://tuestilojunin.com',
  build: { inlineStylesheets: 'always' },
  vite: { build: { assetsInlineLimit: 200000 } },
});
