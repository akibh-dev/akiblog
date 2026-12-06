# Plan 33 — Populate the portfolio projects showcase from GitHub and Forgejo

Status: proposed; planning and temporary read-only API checks only. No application,
configuration, workflow, dependency, or existing plan changes made.
Date: 2026-11-15. User-confirmed Forgejo host: https://git.akibh.dev.

## 1. Outcome and recommended approach

Discover public repositories from GitHub `akibh-dev` and Forgejo `akib`, normalize
their metadata, apply a small editorial selection/override layer, and populate
the existing Astro project workspace at build time. Use the same resolved list
for terminal commands and `/llms.txt`.

Automatically discovered projects go in the existing `archive/` group; that group
means non-featured, not necessarily a repository archived by its host. Preserve
the current featured order through explicit overrides. Keep the E-Code project
as an explicitly manual entry until a public repository is supplied.

Why this fits: the site already builds static HTML and fetches blog posts at
build time. Projects stay visible without JavaScript; the existing vanilla
TypeScript controller continues handling interaction. No new frontend framework,
runtime proxy, database, public token, or browser API request is needed. A source
metadata change becomes visible on the next successful rebuild/deployment.

## 2. Evidence from the current project

- `apps/portfolio/src/data/portfolio.ts` has five hard-coded projects; four have
  `githubUrl`, and E-Code has no source link. Its Akiblog description/stack still
  describes an older SSR/D1 implementation, so existing prose needs review rather
  than being treated as verified current facts.
- `components/sections/Projects.astro` passes those projects to
  `components/islands/projects/ProjectsIsland.astro`.
- Projects are already pure Astro plus `controller.ts`. The migration requested
  by plan17 is present here; do not reintroduce or extend React implementations.
- `islands/projects/types.ts` duplicates the project interface and derives tab
  IDs from display titles. Repository names/titles can collide across hosts.
- `ReadmePanel.astro` is a generated project overview, not the remote README.
  `dummy.ts` supplies placeholder highlights and includes outdated claims.
- `islands/terminal/shell.ts` imports static portfolio data directly. Updating
  only the showcase would leave terminal `projects` / `project` commands stale.
- `/llms.txt` also reads the static projects directly.
- `lib/blog.ts` provides a precedent for a build-only, memoized async loader.
- `astro.config.mjs` uses static output and a restrictive `connect-src`. Build
  fetching needs no browser CSP expansion.
- Actual deployment is GitHub Actions → Cloudflare Pages, as shown by
  `.github/workflows/portfolio-deploy.yml`; Forgejo Actions is intentionally
  disabled. The local Git origin is Forgejo, with a GitHub push mirror.
- Portfolio deployment currently runs on matching pushes or manual dispatch;
  repository metadata changes alone do not trigger it.

## 3. Temporary API checks actually performed

Unauthenticated GET requests, no remote mutations, credentials, or private data:

| Check | Observed result |
|---|---|
| GitHub `/users/akibh-dev/repos?per_page=100&type=owner&sort=full_name` | HTTP 200; 31 public repositories |
| GitHub flags | 6 forks; 5 archived repositories |
| GitHub missing fields | 14 descriptions and 25 homepages absent/empty |
| Existing linked projects | akiblog, black-board, university-management-system, SmartHaat all present |
| Forgejo `/api/v1/users/akib/repos?limit=50&page=1` | HTTP 200; 10 public repositories; `x-total-count: 10` |
| Forgejo-only names in this sample | tic-tac-toe, podman, backend, pokedex, WebFlyx |
| Same-name candidates on both hosts | ...-in-C, akib35, SmartHaat, SystemAnalysisOnIICT, Zakat-and-Donation-Platform |
| Conflicting archived flags | SmartHaat, SystemAnalysisOnIICT, Zakat-and-Donation-Platform: GitHub true, Forgejo false |
| GitHub headers | ETag supplied; unauthenticated limit reported as 60/hour |

Same-name candidates are not proven mirrors. Sample Forgejo `original_url`
values refer to the older GitHub account `akib35`, and `mirror` is false. Neither
name equality nor that flag alone is sufficient to merge repositories.

Temporary response bodies/headers are under `/tmp/akiblog-gh-*` and
`/tmp/akiblog-forgejo-*`; they are evidence from this session, not application
inputs or a permanent cache. Initial sandbox DNS failures were followed by
approved network checks outside the sandbox.

Pagination beyond page 1, authenticated access, language/topic detail endpoints,
conditional 304s, and failure handling were NOT exercised. Both current list
responses fit on one page. No build or browser regression test was needed for
this documentation-only change; the implementation tests below remain future work.

## 4. Discovery, curation, and identity

1. Configure two fixed source accounts: GitHub `akibh-dev`; Forgejo
   `https://git.akibh.dev`, owner `akib`. Do not infer HTTPS hosts from SSH URLs.
2. Discover public owned repositories from each account. Start without tokens;
   these two production endpoints have been verified to work publicly. Exclude
   private/internal repositories regardless of authentication capability.
3. Exclude forks by default, with an explicit per-project opt-in. Exclude profile
   repositories, this account's old profile repo, and owner-selected practice or
   infrastructure repos through a small exclusion list. Propose `akibh-dev` and
   `akib35` as profile exclusions; review other names before adding exclusions.
4. Keep archived repositories eligible: they can be valid portfolio work, and
   SmartHaat is already showcased. Store `repositoryArchived` separately from
   editorial lifecycle status and the UI's non-featured `archive/` folder.
5. Give each logical project a permanent editorial ID. For new discoveries,
   derive a safe ID from provider + configured host + owner + repository identity;
   use provider numeric IDs where available and persist editorial IDs when
   curation is added. Never derive tab/panel identity solely from display title.
6. Merge only explicitly configured mirror pairs into a logical project with
   multiple source links. Seed candidate mappings only after checking their
   relationship; do not silently collapse the five same-name pairs.
7. Each mapping selects one primary source. Primary metadata wins; secondary
   metadata may fill missing descriptive fields but cannot override visibility,
   archive state, or repository-specific metrics. Keep each host's counts
   separate; never sum stars/forks across mirrors.
8. For unmapped discoveries, each host's repository remains a separate project.
   Use an owner/provider suffix in file labels when display names collide.
9. Order featured entries by explicit editorial rank, then other entries by
   pushed timestamp descending with stable ID as tie-breaker. Null timestamps
   sort last. Provisional limit: 20 rendered projects including featured/manual
   entries, to bound pre-rendered panels; keep all discovered records in the
   build result for diagnostics. Provide GitHub and Forgejo profile links for
   the rest. Increase the limit only after checking HTML size and usability.

Discovery is automatic; featured selection, exclusions, mirror identity, display
titles, lifecycle status, full technology stacks, and highlights remain editorial.
These are proposed defaults, not owner decisions already received.

## 5. Data contract and field rules

Use one canonical project type shared by the workspace, terminal, and loader.
Replace GitHub-specific `githubUrl` with provider-neutral `sources` and a primary
source reference; migrate every consumer together.

| Normalized field | Rule |
|---|---|
| ID | Stable project identity, independent of display title |
| Title | Editorial override, otherwise repository name |
| Description | Editorial override, otherwise nonempty primary/secondary description; otherwise honest neutral fallback |
| Source links | Validated public API `html_url`, labeled GitHub / Forgejo; primary first |
| Live URL | Editorial override, otherwise GitHub `homepage` / Forgejo `website`; blank means absent |
| Language | Repository `language`, optional; one language is not a complete stack |
| Tech stack | Editorial override; otherwise language only, or omit empty section |
| Featured/order | Editorial metadata only |
| Lifecycle status | Optional editorial active/shipped/wip; unknown discoveries omit badge/status line rather than invent a state |
| Repository archived | Primary provider's explicit flag, separate from lifecycle |
| Highlights | Verified editorial bullets; omit section when absent; no dummy claims |
| Optional metrics | Stars/forks/pushed date from the relevant source; only render if explicitly included in scope |

Astro interpolation and terminal `textContent` keep repository text escaped.
Validate URL schemes (`https:`; permit `http:` only if intentionally supported
for a live site), field types, lengths, array sizes, and source account/host.
Do not trust upstream homepage URLs as HTML. Reject unexpected API schemas
rather than treating an object/error response as an empty repository list.

Phase 1 does not fetch or render raw README Markdown/HTML or download repo
contents. The existing README-style overview is built from normalized metadata.
Relabel its README.md badge as a project overview to avoid implying it is the
repository README. Full README support would need separate sanitization,
relative-link/image handling, and payload limits.

## 6. Fetching, reliability, and freshness

- Add a build-only `lib/projects.ts` loader with separate GitHub and Forgejo
  adapters and a pure normalization/merge step. Keep it out of browser imports.
- Memoize the resolved promise for each build process, like `getBlogPosts()`.
  This avoids repeated calls by routes in one process; do not assume it shares
  memory across build workers. If Astro runs consumers in isolated workers,
  resolve once in a prebuild step to a gitignored build artifact instead.
- Use direct account repository-list endpoints, not repository search. Read
  all pages: GitHub follows validated same-host next links; Forgejo uses its
  documented pagination and the instance's supported limits. Guard repeated
  pages and cap requests (proposed 20 pages per provider) with a clear error on
  truncation. Do not silently publish a supposedly complete partial list.
- Validate pagination URLs against fixed source hosts. Never send credentials
  to an unrelated redirect/pagination host.
- Proposed bounds: 10-second request timeout, 45-second total provider budget,
  serial requests within each provider. Retry transient network/5xx failure
  once within the budget. For 403/429 rate limiting respect Retry-After/reset;
  skip the retry if the wait would exceed the build budget. Do not retry 401/404
  as transient network failures.
- API options: GitHub JSON Accept header and an explicitly supported API-version
  header selected from current docs; Forgejo JSON Accept header. Confirm exact
  instance capabilities from `swagger.v1.json` before adding optional endpoints.
- Default to anonymous public discovery. If rate limits become a problem, use
  build-step-only GitHub authentication for public metadata, and a separately
  scoped read-only Forgejo token only if required. No `PUBLIC_*` secrets and no
  account-wide authenticated `/user/repos` discovery. Scope tokens to the build
  step rather than the full deployment job. Current five-project curation does
  not justify broad new private-repository permissions.
- No persistent remote-response cache in phase 1. ETags only save transfers
  when the matching body is retained, and 304 rate-limit exemption on GitHub
  requires correct authentication. Add caching later only if measurements
  justify its storage, invalidation, and visibility rules.
- On one provider's transient failure, use fresh results from the other and
  reviewed local editorial/manual fallback entries for affected projects.
  Omit unverified source links and remote metrics from fallback entries. Log a
  concise warning; do not erase working provider results or invent fresh stats.
- A successful response excluding a formerly listed repository is not an
  outage: remove that source from the published result. Do not resurrect its
  old remote metadata through fallback. An explicitly manual project summary
  may remain without that source link. Private/deleted source metadata must not
  be republished from cached responses.
- If both providers fail, allow reviewed local fallback entries to render so
  unrelated portfolio deployment can proceed, with an explicit CI warning. A
  scheduled freshness failure must be visible in job output/summary; it must
  not be reported as successful metadata refresh. Fail the build for invalid
  editorial configuration or duplicate IDs rather than masking programmer errors.
- Extend the existing portfolio deployment workflow with one daily scheduled
  run (proposed 00:17 UTC / 06:17 Bangladesh time), preserving push/manual triggers
  and existing concurrency. Updates ordinarily appear within roughly a day plus
  build time; schedules can be delayed. Manual dispatch provides immediate refresh.
  Do not add a public webhook endpoint for phase 1.
- GitHub Actions is still the only CI runner; retain `.forgejo/workflows/README.md`
  and its intentional Forgejo Actions suppression.

## 7. Proposed implementation sequence and files

All paths below are future work; this plan does not authorize implementation.
Every new or modified code/configuration portion must include the description,
POC, and implementation rationale required by AGENTS.md.

1. **Canonical data and curation.** Introduce shared project/source types and a
   small project curation data module under `apps/portfolio/src/data/`. Move the
   reviewed five existing entries into overrides/manual data, retaining the
   E-Code entry and explicitly correcting stale Akiblog claims. Unify
   `islands/projects/types.ts` with the shared type; update `toProjectFile()` to
   consume stable IDs and disambiguated filenames.
2. **Adapters and resolver.** Add `apps/portfolio/src/lib/projects.ts` (split
   provider modules only if useful). Implement schema validation, pagination,
   explicit mirror merging, exclusions, deterministic ordering, and fallback.
3. **Workspace integration.** Resolve projects in `sections/Projects.astro`.
   Update `ProjectsIsland.astro`, `ReadmePanel.astro`, `ProjectPanel.astro`,
   `Minimap.astro`, and status-dependent chrome to handle multiple providers,
   missing fields, optional lifecycle status, and both account profile links.
   Remove dummy highlights once all consumers support absent real highlights.
   Preserve current layout, tab navigation, history, and responsive behavior.
4. **Consumer consistency.** Resolve the same list in `Terminal.astro` and
   `pages/llms.txt.ts`. Serialize only public normalized projects to the terminal
   wrapper, using the existing blog data-attribute pattern; update `shell.ts`
   to consume it and `commands.ts` to display provider-neutral links. The
   build-only loader must never be imported into that client script. Audit all
   remaining `portfolioData.projects` and `githubUrl` references before removing
   the obsolete static project list and duplicate types.
5. **Refresh and documentation.** Add the schedule/build environment handling in
   `.github/workflows/portfolio-deploy.yml`; document account configuration,
   exclusions, adding a featured project/mirror mapping, freshness, fallback,
   and running a manual rebuild in `docs/portfolio/implementation-notes.md`.
   No changes to `docs/blog/`, AGENTS.md, or existing plan files.

## 8. Implementation validation and acceptance gates

These tests are planned, not completed. Use temporary fixtures for transient
experiments; keep meaningful resolver tests if implementation warrants them.

| Area | Required acceptance |
|---|---|
| Real provider responses | Recheck both public accounts; record schema and actual instance pagination limits |
| Pagination | Exercise multiple pages with small page sizes; no missing/duplicate records; repeated-page/page-cap errors are visible |
| Sparse fields | Null description/homepage/language, empty topics, Unicode and long names render cleanly without invented claims |
| Identity | Same titles across hosts have unique DOM IDs; renaming a display title does not change identity |
| Mirrors | Explicit pair renders once with two links; same-name unpaired repos remain separate; conflicting archive flags obey primary |
| Filtering | Private/internal/forks/profile exclusions behave as specified; archived SmartHaat remains eligible |
| Reliability | One provider down, both down, malformed JSON, timeout, 401, 403/429, 404 and 5xx follow the distinct policies above |
| Visibility changes | Successful removal never restores old remote data; transient fallback never leaks an unverified source link |
| Ordering/limits | Featured order survives discovery; stable ties; all featured/manual entries fit or config validation fails clearly |
| Shared data | Showcase, terminal list/detail, and llms.txt agree on selected projects, ordering, descriptions, and links |
| UI | Initial panel, open/close tabs, history, keyboard navigation, folders, mobile overflow, minimap and optional status fields work |
| Security/static output | Repository text stays escaped; unsafe URLs rejected; source tokens/loader absent from browser bundles and generated public data |
| Browser | No GitHub/Forgejo network calls or new CSP violations; initial project content exists with JavaScript disabled |
| Build/deploy | Use supported Node per `.node-version`; `bun --filter portfolio build` passes; preview HTML and bundle size reviewed before deployment |

Ship when live public discovery includes eligible Forgejo-only repositories,
curated featured projects retain their intended presentation, mirrored sources
have an explicit identity policy, and all three consumers share the result.

## 9. References consulted

- Astro build-time fetching: https://docs.astro.build/en/guides/data-fetching/
- GitHub repository APIs: https://docs.github.com/en/rest/repos/repos
- GitHub rate limits: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- GitHub retries, pagination, and conditional requests: https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api
- Forgejo pagination and instance OpenAPI discovery: https://forgejo.org/docs/latest/user/api/usage/
- Public GitHub account checked: https://github.com/akibh-dev
- Public Forgejo account checked: https://git.akibh.dev/akib
