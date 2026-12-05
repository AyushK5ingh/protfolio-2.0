// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.ayushk5ingh.tech',
  integrations: [sitemap()],
  build: { inlineStylesheets: 'auto' },
});
