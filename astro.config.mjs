// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.ayushk5ingh.tech',
  // lastmod tells search engines when the pages last changed (the build date)
  integrations: [sitemap({ lastmod: new Date() })],
  // one-page site: the old About page lives on the home page now
  redirects: { '/about': '/#about' },
  build: { inlineStylesheets: 'auto' },
});
