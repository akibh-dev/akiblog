/* For more details, see docs/portfolio/implementation-notes.md#astro-config-mjs-note-1. */

import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { LEGAL_UPDATED } from './src/data/legal.ts';

// build time = when the homepage last changed (projects + blog posts are pulled at build)
const BUILT_AT = new Date().toISOString();

export default defineConfig({
  output: 'static',
  site: 'https://akibh.dev',
  // sitemap: emits sitemap-index.xml + sitemap-0.xml from `site` at build;
  // robots.txt points crawlers at it. The 404 page is filtered out.
  // <lastmod> tells Google what to recrawl: the homepage changes every (weekly) build,
  // policy pages only when their text does (src/data/legal.ts).
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/404'),
      serialize: (item) => ({ ...item, lastmod: LEGAL_UPDATED[new URL(item.url).pathname] ?? BUILT_AT }),
    }),
  ],
  // For more details, see docs/portfolio/implementation-notes.md#astro-config-mjs-note-2.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        // README images in the Projects workspace: keep in sync with README_IMG_HOSTS (src/lib/projects.ts)
        "img-src 'self' data: https://blog.akibh.dev https://akiblog.pages.dev https://raw.githubusercontent.com https://user-images.githubusercontent.com https://git.akibh.dev",
        "font-src 'self'",
        "connect-src 'self' https://cloudflareinsights.com",
        "frame-src https://challenges.cloudflare.com",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
      ],
      scriptDirective: {
        resources: ["'self'", "https://challenges.cloudflare.com", "https://static.cloudflareinsights.com"],
      },
      styleDirective: {
        resources: ["'self'", { resource: "'unsafe-inline'", kind: "attribute" }],
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      watch: {
        ignored: ['**/.wrangler/**'],
      },
    },
  },
});
