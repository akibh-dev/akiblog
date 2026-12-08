<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/a-dark.svg">
  <img src="docs/brand/a-light.svg" width="140" alt="Animated letter A: it pops in, colorful paint sweeps across it, then it settles in one color">
</picture>

# akiblog

### My corner of the web: a portfolio and a blog.
Static first · no trackers · works without JavaScript · built with Astro

[![akibh.dev](https://img.shields.io/badge/Portfolio-akibh.dev-black?style=for-the-badge&logo=astro)](https://akibh.dev)
[![blog.akibh.dev](https://img.shields.io/badge/Blog-blog.akibh.dev-black?style=for-the-badge&logo=markdown)](https://blog.akibh.dev)

![Astro 7](https://img.shields.io/badge/Astro-7-black?logo=astro)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4-black?logo=tailwindcss)
![TypeScript](https://img.shields.io/badge/TypeScript-5-black?logo=typescript)
![Bun](https://img.shields.io/badge/Bun-Turborepo-black?logo=bun)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-black?logo=cloudflarepages)
[![License: MIT](https://img.shields.io/badge/License-MIT-black)](LICENSE)

</div>

---

This repo holds the two sites behind **akibh.dev**. It is not a product or a template, just my own home on the
internet, kept small and fast. Both sites are Astro apps in one Bun + Turborepo workspace, deployed to
Cloudflare Pages. Interactive bits are plain Astro components with a little vanilla TypeScript, no UI framework.

<div align="center">
<table>
<tr>
<td align="center" width="170">🧑‍💻<br><b>Portfolio</b><br>projects, skills, contact</td>
<td align="center" width="170">✍️<br><b>Blog</b><br>notes written in Markdown</td>
<td align="center" width="170">⌨️<br><b>Terminal</b><br>browse the site by typing</td>
<td align="center" width="170">🌗<br><b>Light and dark</b><br>on both sites</td>
</tr>
</table>
</div>

## 🧑‍💻 Portfolio · [akibh.dev](https://akibh.dev)

- About, skills, résumé and a playful **terminal** you can type commands into
- **Projects** pulled from GitHub and my own Forgejo, with language bars and README previews
- Latest posts fetched from the blog
- A **contact form** behind Cloudflare Turnstile, sent through Purelymail SMTP from a Pages Function
- Privacy, security and terms pages, plus `llms.txt`

## ✍️ Blog · [blog.akibh.dev](https://blog.akibh.dev)

- Posts are Markdown, kept in a separate `notes` repo and synced in at build time
- Tags, table of contents, reading time, callouts and code blocks with language labels
- Full-text search with **Pagefind**, comments with **giscus**
- Generated **Open Graph cards** for every post
- RSS, a JSON feed of posts, `llms.txt` and a raw `.md` version of each post

## 🗂️ Layout

```text
apps/
  portfolio/   akibh.dev       Astro + Pages Functions (contact form)
  blog/        blog.akibh.dev  Astro + Pagefind, content from ../notes
packages/
  tsconfig/    shared TypeScript config
docs/          implementation notes and UI references
plan/          numbered plans; each change gets a new one
```

## 🚀 Run it

```sh
bun install
bun run dev              # both sites
bun run dev:portfolio    # http://localhost:4322
bun run dev:blog         # needs the notes repo at ../notes (or set NOTES_DIR)
bun run build            # build everything with Turborepo
```

<details>
<summary><b>Deployment</b></summary>

Each site is its own Cloudflare Pages project, deployed by a GitHub Actions workflow
(`portfolio-deploy.yml`, `blog-deploy.yml`). `bun run deploy:blog` triggers the blog workflow, which
builds from whatever is pushed to the notes repo.

The portfolio's contact function reads `CONTACT_EMAIL`, `SMTP_PASS`, `TURNSTILE_SECRET` and
`TURNSTILE_HOSTNAMES` from the Pages environment (use `.dev.vars` locally; it is git-ignored).

</details>

---

<div align="center">
<sub>Made by <a href="https://akibh.dev">Md Akib Hasan</a> · code under the <a href="LICENSE">MIT License</a>, posts and words are my own</sub>
</div>
