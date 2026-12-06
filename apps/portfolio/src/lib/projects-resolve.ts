/* For more details, see docs/portfolio/implementation-notes.md#src-lib-projects-resolve-ts-note-1. */
/**
 * Pure placement logic for the Projects workspace: raw repos from both
 * hosts + editorial config (data/projects.ts) → ordered Project list.
 * No network, no Astro, so it is unit-tested directly (apps/portfolio/tests/projects-resolve.test.ts).
 * Fetching and README rendering live in lib/projects.ts.
 */
import {
  ARCHIVED,
  CATEGORIES,
  CATEGORY_OF,
  EXCLUDE,
  FEATURED_EXTRA,
  INCLUDE_FORKS,
  MANUAL,
  MIRRORS,
  NOT_FEATURED,
  OVERRIDES,
  SOURCES,
  type Category,
  type Host,
  type Override,
} from "../data/projects";

/** One repository as a host reported it, normalized across GitHub/Forgejo. */
export interface RawRepo {
  host: Host;
  owner: string;
  name: string;
  url: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  stars: number;
  forks: number;
  archived: boolean;
  fork: boolean;
  private: boolean;
  defaultBranch: string;
  pushedAt: string | null;
  /** Filled by lib/projects.ts after placement (only for rendered repos). */
  languages?: Record<string, number>;
}

export interface Source {
  host: Host;
  url: string;
  stars: number;
  forks: number;
  /** archived flag on that host (badge only, never placement) */
  archived: boolean;
}

export interface LangShare {
  name: string;
  pct: number;
}

export interface Readme {
  html: string;
  lines: number;
  /** heading/paragraph outline for the minimap: h=heading, l=list, c=code, p=prose, ""=gap */
  outline: { kind: "h" | "l" | "c" | "p" | ""; len: number }[];
  truncated: boolean;
  url: string;
}

export interface Project {
  /** stable DOM/tab id, independent of the display title */
  id: string;
  /** repo name (what the editorial lists match against) */
  name: string;
  /** tree/tab label */
  file: string;
  title: string;
  description: string;
  /** tree folder: "featured" | a category | "misc" | "archive" */
  group: string;
  category: Category;
  featured: boolean;
  sources: Source[];
  liveUrl?: string;
  stack: string[];
  language?: string;
  languages: LangShare[];
  defaultBranch: string;
  pushedAt?: string;
  /** pushed in the last 30 days → green dot in tree/tabs */
  active: boolean;
  readme?: Readme;
}

export interface Placement {
  projects: Project[];
  /** non-empty folders in render order */
  groups: string[];
  /** repo names that fell through to misc/ */
  unmapped: string[];
}

const lc = (s: string) => s.toLowerCase();
const has = (list: readonly string[], name: string) => list.some((n) => lc(n) === lc(name));
const lookup = <T,>(rec: Record<string, T>, name: string): T | undefined =>
  Object.entries(rec).find(([k]) => lc(k) === lc(name))?.[1];
const slug = (s: string) => lc(s).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "repo";

/** https only; a homepage that points back at a code host is not a live site. */
export function safeLiveUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:") return undefined;
    const codeHosts = [new URL(SOURCES.github.web).host, new URL(SOURCES.forgejo.web).host];
    return codeHosts.includes(u.host) ? undefined : u.href;
  } catch {
    return undefined;
  }
}

export function langShares(bytes: Record<string, number> | undefined, max = 5): LangShare[] {
  const entries = Object.entries(bytes ?? {}).filter(([, b]) => b > 0);
  const total = entries.reduce((s, [, b]) => s + b, 0);
  if (!total) return [];
  entries.sort((a, b) => b[1] - a[1]);
  // slivers under 1% fold into "Other" so the legend never shows "HTML 0%"
  const top = entries
    .map(([name, b]) => ({ name, pct: (b / total) * 100 }))
    .filter((l) => l.pct >= 1)
    .slice(0, max);
  const rest = 100 - top.reduce((s, l) => s + l.pct, 0);
  if (rest >= 0.5) top.push({ name: "Other", pct: rest });
  return top.map((l) => ({ ...l, pct: Math.round(l.pct * 10) / 10 }));
}

const DAY = 86_400_000;

/**
 * @param repos   every public repo both hosts returned (unfiltered)
 * @param pinned  GitHub pinned repo names in pin order
 * @param now     injectable clock (tests)
 */
export function resolveProjects(repos: RawRepo[], pinned: string[], now = Date.now()): Placement {
  // 1. eligibility: public, not excluded, forks only when opted in
  const eligible = repos.filter(
    (r) => !r.private && !has(EXCLUDE, r.name) && (!r.fork || has(INCLUDE_FORKS, r.name))
  );

  // 2. merge explicit mirrors; everything else stays one-project-per-repo
  const units: RawRepo[][] = [];
  const mirrorSlot = new Map<string, RawRepo[]>();
  for (const r of eligible) {
    const mirror = lookup(MIRRORS, r.name);
    if (!mirror) {
      units.push([r]);
      continue;
    }
    const key = lc(r.name);
    const slot = mirrorSlot.get(key);
    if (slot) slot.push(r);
    else {
      const fresh = [r];
      mirrorSlot.set(key, fresh);
      units.push(fresh);
    }
  }
  for (const unit of units) {
    const primary = lookup(MIRRORS, unit[0]!.name)?.primary;
    if (primary) unit.sort((a, b) => (a.host === primary ? -1 : b.host === primary ? 1 : 0));
  }

  const featuredNames = [...pinned, ...FEATURED_EXTRA].filter((n) => !has(NOT_FEATURED, n));
  const unmapped: string[] = [];

  const build = (name: string, over: Override | undefined, unit: RawRepo[]): Project => {
    const [p, s] = unit;
    const category = lookup(CATEGORY_OF, name) ?? "misc";
    if (category === "misc") unmapped.push(name);
    const archived = has(ARCHIVED, name);
    const featured = !archived && has(featuredNames, name);
    const languages = langShares(p?.languages);
    const pushedAt = unit.map((r) => r.pushedAt).filter(Boolean).sort().at(-1) ?? undefined;
    const language = p?.language ?? s?.language ?? languages[0]?.name;
    return {
      id: p ? slug(`${p.host}-${p.owner}-${p.name}`) : slug(`manual-${name}`),
      name,
      file: `${slug(name)}.md`,
      title: over?.title ?? name,
      description:
        over?.description ?? (p?.description?.trim() || s?.description?.trim() || "No description provided yet."),
      group: archived ? "archive" : featured ? "featured" : category,
      category,
      featured,
      sources: unit.map((r) => ({ host: r.host, url: r.url, stars: r.stars, forks: r.forks, archived: r.archived })),
      liveUrl: safeLiveUrl(over?.liveUrl) ?? safeLiveUrl(p?.homepage) ?? safeLiveUrl(s?.homepage),
      stack: over?.stack ?? (languages.length ? languages.filter((l) => l.name !== "Other").map((l) => l.name).slice(0, 4) : language ? [language] : []),
      ...(language ? { language } : {}),
      languages,
      defaultBranch: p?.defaultBranch ?? "main",
      ...(pushedAt ? { pushedAt } : {}),
      active: pushedAt ? now - Date.parse(pushedAt) < 30 * DAY : false,
    };
  };

  const projects = [
    ...units.map((u) => build(u[0]!.name, lookup(OVERRIDES, u[0]!.name), u)),
    ...MANUAL.filter((m) => !units.some((u) => lc(u[0]!.name) === lc(m.name))).map((m) => build(m.name, m, [])),
  ];

  // duplicate file labels (unmerged same-name repos) get a host suffix
  const seen = new Map<string, number>();
  for (const pr of projects) seen.set(pr.file, (seen.get(pr.file) ?? 0) + 1);
  for (const pr of projects)
    if ((seen.get(pr.file) ?? 0) > 1) pr.file = pr.file.replace(/\.md$/, `@${pr.sources[0]?.host ?? "manual"}.md`);

  const ids = new Set<string>();
  for (const pr of projects) {
    if (ids.has(pr.id)) throw new Error(`[projects] duplicate project id "${pr.id}"`);
    ids.add(pr.id);
  }

  // 3. order: featured in pin order, then folders, newest push first
  const order = ["featured", ...CATEGORIES, "misc", "archive"];
  const rank = (pr: Project) =>
    pr.group === "featured" ? featuredNames.findIndex((n) => lc(n) === lc(pr.name)) : 0;
  projects.sort(
    (a, b) =>
      order.indexOf(a.group) - order.indexOf(b.group) ||
      rank(a) - rank(b) ||
      (b.pushedAt ?? "").localeCompare(a.pushedAt ?? "") ||
      a.id.localeCompare(b.id)
  );

  return { projects, groups: order.filter((g) => projects.some((p) => p.group === g)), unmapped };
}

/** Editorial-config sanity checks: fail the build on typos, not silently. */
export function validateConfig() {
  const cats = new Set<string>([...CATEGORIES, "misc"]);
  for (const [name, cat] of Object.entries(CATEGORY_OF))
    if (!cats.has(cat)) throw new Error(`[projects] CATEGORY_OF["${name}"] = "${cat}" is not in CATEGORIES`);
  for (const [name, m] of Object.entries(MIRRORS))
    if (m.primary !== "github" && m.primary !== "forgejo")
      throw new Error(`[projects] MIRRORS["${name}"].primary must be "github" or "forgejo"`);
}
