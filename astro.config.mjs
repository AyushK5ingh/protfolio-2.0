// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.ayushk5ingh.tech',
  integrations: [sitemap()],
  // one-page site: the old About page lives on the home page now
  redirects: { '/about': '/#about' },
  build: { inlineStylesheets: 'auto' },
});
