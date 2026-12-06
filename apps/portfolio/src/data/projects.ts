/* For more details, see docs/portfolio/implementation-notes.md#src-data-projects-ts-note-1. */
/**
 * Editorial control for the Projects workspace. Edit this file to decide
 * where each repository appears. lib/projects.ts discovers public repos
 * from GitHub + Forgejo at build time, and these lists decide placement.
 *
 * Placement (one folder per repo, first match wins):
 *   1. EXCLUDE          → hidden everywhere (forks are hidden unless in INCLUDE_FORKS)
 *   2. ARCHIVED         → archive/   (beats pinned)
 *   3. featured         → featured/  = GitHub pins (FALLBACK_PINNED without a token)
 *                          + FEATURED_EXTRA, minus NOT_FEATURED
 *   4. CATEGORY_OF[name] → that category folder
 *   5. otherwise        → misc/      (listed in the build log so you can map it)
 *
 * Repo names are matched case-insensitively. Changes go live on the next
 * deploy (push, weekly cron, or manual workflow dispatch).
 */

export type Host = "github" | "forgejo";

export const SOURCES = {
  github: { owner: "akibh-dev", api: "https://api.github.com", web: "https://github.com" },
  forgejo: { owner: "akib", api: "https://git.akibh.dev/api/v1", web: "https://git.akibh.dev" },
} as const;

/** Folder order in the tree (after featured/, before misc/ and archive/). */
export const CATEGORIES = ["web", "mobile", "backend", "tools", "academic", "labs"] as const;
export type Category = (typeof CATEGORIES)[number] | "misc";

export const CATEGORY_OF: Record<string, Category> = {
  akiblog: "web",
  "notice-board": "web",
  news: "web",
  notes: "web",
  "movie-review": "web",
  eRecruitment: "web",
  "black-board": "web",
  "tic-tac-toe": "web",
  pokedex: "web",
  WebFlyx: "web",
  "my-companion": "mobile",
  "e-code-verifier": "mobile",
  backend: "backend",
  AuthLab: "backend",
  secureLab: "backend",
  dApp: "backend",
  blockflow: "tools",
  queryCraft: "tools",
  auto_report_tool: "tools",
  "university-management-system": "academic",
  AutoParking: "academic",
  SmartHaat: "academic",
  "Zakat-and-Donation-Platform": "academic",
  SystemAnalysisOnIICT: "academic",
  SoftwareArchitecture489: "academic",
  "...-in-C": "labs",
  "leetCode-X-Practice": "labs",
  python: "labs",
  MyMLPrac: "labs",
  podman: "labs",
  "mailer-test": "labs",
};

/** Shown in archive/ regardless of pins or host flags (manual list only). */
export const ARCHIVED: string[] = [
  "SmartHaat",
  "Zakat-and-Donation-Platform",
  "SystemAnalysisOnIICT",
  "SoftwareArchitecture489",
  "mailer-test",
];

/** Never shown (profile/config repos). Forks are excluded automatically. */
export const EXCLUDE: string[] = ["akibh-dev", "akib35", "Resume"];
export const INCLUDE_FORKS: string[] = [];

/** Featured adjustments on top of the GitHub pins. */
export const FEATURED_EXTRA: string[] = [];
export const NOT_FEATURED: string[] = [];
/** Used when the pinned list can't be read (no token / GraphQL down). */
export const FALLBACK_PINNED = ["blockflow", "my-companion", "notice-board", "black-board", "akiblog"];

/**
 * Same repository on both hosts → one project with two source links.
 * Only listed names are merged; a same-named pair not listed stays separate.
 */
export const MIRRORS: Record<string, { primary: Host }> = {
  blockflow: { primary: "forgejo" },
  SmartHaat: { primary: "github" },
  "Zakat-and-Donation-Platform": { primary: "github" },
  SystemAnalysisOnIICT: { primary: "github" },
  "...-in-C": { primary: "github" },
};

export interface Override {
  title?: string;
  description?: string;
  liveUrl?: string;
  stack?: string[];
}

/** Per-repo text the APIs don't have (or have wrong). */
export const OVERRIDES: Record<string, Override> = {
  akiblog: {
    title: "Akiblog",
    description: "Monorepo behind akibh.dev: this Astro portfolio and the blog, statically built and served from Cloudflare Pages.",
    stack: ["Astro", "TypeScript", "Tailwind CSS", "Cloudflare Pages", "Bun"],
  },
  "black-board": {
    title: "Black Board",
    description: "Real-time multi-user drawing workspace: a shared canvas kept in sync between clients over WebSockets.",
    stack: ["Go", "Gorilla WebSocket", "HTML5 Canvas", "JavaScript"],
  },
  "university-management-system": {
    description: "University administration: student enrollment, department courses and grade records behind REST endpoints.",
    stack: ["Python", "Django", "PostgreSQL", "Docker"],
  },
  SmartHaat: {
    description: "Livestock marketplace connecting farmers and buyers, with catalog filtering, carts and admin panels.",
    stack: ["Django", "Vue.js", "PostgreSQL", "REST API"],
  },
};

/** Projects with no public repository, rendered from this data alone. */
export const MANUAL: (Override & { name: string; title: string; description: string })[] = [
  {
    name: "e-code-verifier",
    title: "E-Code Verifier Mobile",
    description: "Cross-platform app that scans barcodes and E-Codes to show food ingredient safety profiles.",
    stack: ["Flutter", "Dart", "Firebase", "REST API"],
  },
];
