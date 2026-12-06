# Plan 34 — Live projects workspace: GitHub + Forgejo, pinned featured, categories, richer editor UI

> Refines the untracked `plan/plan33.md` (data-pipeline design), which stays as is per AGENTS.md rule 2.
> Status: approved by the user 2026-12-06; no code written yet.

## Context

The Projects section (`components/sections/Projects.astro` → `islands/projects/ProjectsIsland.astro`) shows 5 hard-coded
entries from `data/portfolio.ts`, with fake highlights from `islands/projects/dummy.ts` and stale claims (Akiblog "SSR/D1").
Goal: build-time data from **github.com/akibh-dev** + **git.akibh.dev/akib** (public only). Featured = GitHub pinned repos.
Everything else is listed by category, and a hand-picked set goes to archive/. The Zed-style editor gets real content and real interaction.

### What the APIs return today (checked 2026-12-06)
- **GitHub pinned (GraphQL):** blockflow, my-companion, notice-board, black-board, akiblog.
- **GitHub:** 31 public repos: 6 forks (awesome-cuda-books, computer-science, register, rustlings, sharelatex,
  system-design-primer), 2 profile repos (akibh-dev, akib35), plus Resume. Topics are nearly empty, so categories have to be editorial.
- **Forgejo:** 11 public repos. Forgejo-only: tic-tac-toe, podman, backend, pokedex, WebFlyx. On both hosts: blockflow,
  SmartHaat, SystemAnalysisOnIICT, Zakat-and-Donation-Platform, ...-in-C, akib35.
- Lang icons exist for C, C++, Go, Java, JS, Python, Rust, TS (`src/icons/lang/`) and Astro (`icons/tech/AstroIcon`).
  Kotlin, Vue, HTML, Jupyter and HCL have none and fall back to FileText.

## User decisions
| Topic | Decision |
|---|---|
| Featured | GitHub pinned repos via GraphQL, using `GITHUB_TOKEN` in Actions and `GITHUB_TOKEN`/`gh auth token` locally. Without a token, fall back to a curated list of the current 5 pins |
| Categories | **Editorial map only** (repo → category) in a data file. Unmapped repos go to `misc/` |
| Archive | **Manual list only**. The host `archived` flag is ignored for placement (it can still show as a badge) |
| UI extras | Real README render, Ctrl+P file finder, language icons + language bar, live repo stats |

## Who controls placement (all in `data/projects.ts`)
A repo lands in exactly one folder. The first matching rule wins:
1. `EXCLUDE` → hidden everywhere (forks are hidden automatically. `INCLUDE_FORKS` lets a named fork back in).
2. `ARCHIVED` → `archive/` (beats pinned, so an old repo can stay pinned on GitHub but sit in archive/ here).
3. `FEATURED` → `featured/`, in the order given. If unset, the GitHub pins are used (fallback when there is no token: `FALLBACK_PINNED`).
   `FEATURED_EXTRA` adds a non-pinned repo (for example a Forgejo-only one) to featured. `NOT_FEATURED` hides a pin from featured.
4. `CATEGORY_OF[name]` → that category folder.
5. Otherwise → `misc/`. The build log lists every repo that fell through, so new repos are easy to spot and map.
Also per repo: `OVERRIDES` (title, description, live URL, stack, order), `MIRRORS` (which host is primary), and the order of `CATEGORIES` sets the folder order.
Every move is a one-line edit to this file, then the next deploy (push, daily cron or manual dispatch).

## Design

### 1. Data layer (build-only)
- **New `apps/portfolio/src/data/projects.ts`** (editorial config, no fetching):
  - `SOURCES`: GitHub `akibh-dev`, Forgejo `https://git.akibh.dev` owner `akib`.
  - `CATEGORIES`: ordered folders, for example `web`, `mobile`, `systems`, `tools`, `academic`, `labs` (final names during implementation, confirmed with the user).
  - `CATEGORY_OF: Record<repoName, category>`, `ARCHIVED: repoName[]`, `EXCLUDE: repoName[]` (profile repos and Resume. Forks are excluded by rule).
  - `MIRRORS: Record<name, {primary: 'github'|'forgejo'}>` for explicit pairs only (blockflow, SmartHaat, …). Each host's stars stay separate.
  - `OVERRIDES`: optional title, description, live URL and stack per repo (keeps the E-Code manual entry and fixes the akiblog text).
  - `FALLBACK_PINNED`: the current 5 pin names.
- **New `apps/portfolio/src/lib/projects.ts`** with a memoized `getProjects()`, following `src/lib/blog.ts` (`getBlogPosts`):
  - GitHub REST `/users/akibh-dev/repos?type=owner&per_page=100` (with pagination), GraphQL `pinnedItems` (needs the token),
    `/repos/{o}/{r}/languages`, `/repos/{o}/{r}/readme` (raw).
  - Forgejo `/api/v1/users/akib/repos?limit=50&page=n`, `/repos/{o}/{r}/languages`, `/repos/{o}/{r}/raw/README.md` (try a few filename variants).
  - Filter: `private` false, not a fork, not in EXCLUDE. Merge MIRRORS. Group as `featured` (pinned order) → category folders → `archive`.
    Featured items still keep their category for the finder filter.
  - Reliability (from plan33 §6): 10 s timeout per request, one retry on 5xx, schema check before trusting a list. If a provider fails,
    use the other provider plus OVERRIDES and log a CI warning. Never publish a partial list as if it were complete. Fail the build on bad editorial config or duplicate IDs.
- **One canonical `Project` type** replaces `githubUrl` with `sources: {host, url, stars, forks, archived}[]`,
  plus `id` (`host-owner-repo`, so tabs no longer depend on titles), `category`, `group`, `languages: {name, pct}[]`,
  `defaultBranch`, `pushedAt`, `liveUrl`, `readmeHtml?`. Merge `islands/projects/types.ts` into it and drop `status`/`STATUS_META` dirty-dot
  logic, or derive it (pushed within 30 days → "active" dot).

### 2. README rendering (build time, sanitized)
- Add `@astrojs/markdown-remark` (Astro's own pipeline, pinned to match astro) + `rehype-sanitize` as explicit portfolio deps.
- Rewrite relative links to the repo's blob URL and relative images to raw URLs (`raw.githubusercontent.com`, `git.akibh.dev/.../raw`).
  Add those two hosts to `img-src` in `astro.config.mjs` CSP.
- Cap the README at about 60 KB (a longer one is truncated with an "open on GitHub ↗" link). With no README, show the generated overview (description, stack, links), as `ReadmePanel.astro` does today.
- Style it with the existing prose tokens. Reuse ideas from `apps/blog/src/lib` remark plugins only if they lift cleanly. No cross-app imports.

### 3. Workspace UI (pure Astro + vanilla TS, AGENTS rule 5)
- **`chrome/ProjectPanel.astro`**: tree = `featured/` → `<category>/` … → `archive/`, with file names like `blockflow.md`. Each file gets a language icon via a small
  `LANG_ICON` map onto the existing `src/icons` exports. Replace `GROUP_ORDER` with data-driven folders, and replace the controller's hard-coded `folders` record with
  keys read from `[data-folder]` in the DOM. Footer: two links, GitHub ↗ and Forgejo ↗.
- **`chrome/ReadmePanel.astro`**: header badges (host icon(s), ★ per source, "archived" when the host flag is set, Featured).
  Language bar: a stacked bar with a legend, using a fixed palette that works in light and dark themes. Then the README HTML, or the fallback overview. Footer links to each source and the live site.
- **`chrome/StatusBar.astro`**: real `defaultBranch` (instead of "main"), primary language (instead of "Markdown"), ★ total for the primary source, and "pushed 3d ago".
  The controller swaps these from `data-*` attributes on each panel, like it does for `data-lines` today.
- **`chrome/Minimap.astro`**: build rows from the README headings and paragraph lengths, with no `getHighlights` dependency.
- **File finder (new `chrome/FileFinder.astro` + controller code)**: Ctrl/⌘+P and the existing "Project search" ChromeButton open a
  modal list (dialog element) with fuzzy match over title, category and language. ↑/↓/Enter calls the existing `activate(id)`, Esc closes.
  Optional prefixes: `@web` filters by category, `#go` by language. Accessible: `role="combobox"` + `listbox`, focus returns to the trigger.
- **Delete `dummy.ts`** and `getHighlights` (used in ReadmePanel, Minimap, StatusBar).
- Payload: about 25 projects pre-rendered, with README HTML in hidden panels. Check `dist/index.html` size, and if it goes over about 400 KB,
  move README HTML into `<template>` elements and hydrate them on activate.

### 4. Other consumers
- `islands/terminal/Terminal.astro` / `shell.ts` / `commands.ts`: serialize the public subset of the projects to a data attribute (the same pattern the blog posts use).
  `projects` lists by group, `project <n|name>` shows the sources. Optional extra: `projects --cat web`.
- `pages/llms.txt.ts`: switch to `getProjects()` and the `sources` field.
- Remove `projects` and `Project` from `data/portfolio.ts` once nothing references them.

### 5. Freshness (CI)
- `.github/workflows/portfolio-deploy.yml`: add `schedule: cron '17 0 * * *'` (daily) and pass
  `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}` to the build step only. Push and dispatch triggers stay as they are.
- Document the editorial files (adding a category or archiving a repo) in `docs/portfolio/implementation-notes.md`.
  Every new or changed code file starts with the AGENTS rule 4 header (description, POC, why).

## Phasing (separate branches per global CLAUDE.md)
1. `projects-data`: data/projects.ts, lib/projects.ts, canonical type, wiring into the island, terminal and llms.txt, deleting dummy.ts, CI cron.
2. `projects-readme`: README fetch, sanitize and render, CSP img-src, minimap from README.
3. `projects-ui`: language icons + bar, live status bar, file finder.

## Verification
- `bun --filter portfolio build` with and without `GITHUB_TOKEN`. Without it, the log shows a fallback warning and the 5 fallback pins are featured.
- Simulate a provider outage (point the Forgejo URL at a bad host via env): the build still succeeds with GitHub data and a warning.
- `bun --filter portfolio preview` and check in the browser: tree folders, opening and closing tabs, history arrows, Ctrl+P finder (keyboard only),
  README images load with no CSP errors in the console, light and dark themes, mobile layout. No GitHub or Forgejo requests from the browser.
- Grep `dist/` for the token (must be absent) and check the `index.html` size.
- Terminal `projects` / `project blockflow` and `/llms.txt` match the workspace.
- A small resolver self-check (fixture JSON → expected groups, mirror merge, excludes, archive) runs with `bun test`.
