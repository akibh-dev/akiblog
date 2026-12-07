/* For more details, see docs/portfolio/implementation-notes.md#src-data-legal-ts-note-1. */
/**
 * "Last updated" dates of the policy pages, in one place so the page header
 * and the sitemap's <lastmod> (astro.config.mjs) can never disagree.
 * Change a page's text → change its date here in the same commit.
 */
export const LEGAL_UPDATED = {
  "/privacy/": "2026-12-07",
  "/terms/": "2026-10-23",
  "/security/": "2026-12-07",
} as const;
