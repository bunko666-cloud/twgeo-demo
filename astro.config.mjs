// @ts-check
import { defineConfig } from 'astro/config';

// GitHub Pages 子路徑部署：ASTRO_BASE=/twgeo-demo/ npm run build
export default defineConfig({
  output: 'static',
  site: 'https://bunko666-cloud.github.io',
  base: process.env.ASTRO_BASE || '/',
  build: { assets: '_assets' },
  // maplibre-gl 本體約 1 MB（gzip 約 290 kB），刻意整包打包以避免外部 CDN
  vite: { build: { chunkSizeWarningLimit: 1200 } },
});
