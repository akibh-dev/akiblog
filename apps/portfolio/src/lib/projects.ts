/* For more details, see docs/portfolio/implementation-notes.md#src-lib-projects-ts-note-1. */
/**
 * Build-time project discovery for the Projects workspace, the terminal
 * and llms.txt. Never imported by browser code.
 *
 *   GitHub  /users/akibh-dev/repos (paged) + GraphQL pinnedItems (token only)
 *   Forgejo /api/v1/users/akib/repos (paged)
 *   then, per rendered repo: languages + README (rendered, sanitized)
 *
 * Why build time: the site is static, so visitors make no API calls, the
 * CSP stays closed, and the token never leaves CI. Freshness comes from the
 * weekly scheduled deploy (.github/workflows/portfolio-deploy.yml).
 *
 * Why a token for public data: GitHub's pinned list exists only in GraphQL,
 * which needs auth even for public reads, and anonymous REST allows 60
 * requests/hour per IP (one build makes ~50). Without a token we skip
 * GraphQL, use FALLBACK_PINNED and log a warning.
 *
 * Failure policy: a host that fails contributes nothing (warning, build
 * continues with the other host + MANUAL entries); a failed languages/README
 * call only empties that field. Bad editorial config fails the build.
 */
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { FALLBACK_PINNED, SOURCES, type Host } from "../data/projects";
import { resolveProjects, validateConfig, type Placement, type RawRepo, type Readme } from "./projects-resolve";

export type { Project, Source, LangShare, Placement } from "./projects-resolve";

const env = (k: string): string | undefined =>
  (import.meta.env?.[k] as string | undefined) ?? (typeof process !== "undefined" ? process.env[k] : undefined);
const TOKEN = env("GITHUB_TOKEN") ?? env("GH_TOKEN");
const TIMEOUT_MS = 10_000;
const MAX_PAGES = 20;
const README_MAX = 60_000;
/** README images are kept only from these hosts (mirrored in the CSP img-src). */
export const README_IMG_HOSTS = ["raw.githubusercontent.com", "user-images.githubusercontent.com", "git.akibh.dev"];

const warn = (msg: string) => {
  console.warn(`[projects] ${msg}`);
  // in GitHub Actions this also becomes a yellow annotation on the run page, so a dropped host isn't silent
  if (env("GITHUB_ACTIONS") === "true") console.log(`::warning title=Projects data::${msg.replace(/\r?\n/g, " ")}`);
};

/** set once GitHub answers 401: an expired/revoked token must not wipe the GitHub projects */
let tokenRejected = false;

async function request(url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status >= 500 && attempt === 0) return request(url, init, 1);
    const headers = init.headers as Record<string, string> | undefined;
    if (res.status === 401 && headers?.Authorization && url.startsWith(SOURCES.github.api)) {
      // public data needs no auth: retry anonymously (60 req/h) instead of dropping every GitHub repo
      if (!tokenRejected) warn("GitHub rejected the token (expired or revoked?) — continuing without it; replace PROJECTS_GH_TOKEN");
      tokenRejected = true;
      const { Authorization: _drop, ...anon } = headers;
      return request(url, { ...init, headers: anon }, attempt);
    }
    return res;
  } catch (err) {
    if (attempt === 0) return request(url, init, 1);
    throw err;
  }
}

const ghHeaders = (accept = "application/vnd.github+json"): Record<string, string> => ({
  Accept: accept,
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "akibh-portfolio-build",
  ...(TOKEN && !tokenRejected ? { Authorization: `Bearer ${TOKEN}` } : {}),
});
const fjHeaders = { Accept: "application/json", "User-Agent": "akibh-portfolio-build" };

/**
 * Why a request failed, in words a CI log reader can act on: GitHub
 * rate limits are told apart from Cloudflare blocks in front of Forgejo
 * (Bot Fight Mode / WAF), which answer 403 too and need a dashboard change.
 */
async function describeFailure(res: Response, url: string): Promise<string> {
  const h = res.headers;
  const body = (await res.text().catch(() => "")).slice(0, 300);
  const host = new URL(url).host;
  let hint = "";
  if (host === new URL(SOURCES.github.api).host && (res.status === 403 || res.status === 429)) {
    const remaining = h.get("x-ratelimit-remaining");
    hint =
      remaining === "0" || res.status === 429
        ? ` — GitHub rate limit (resets ${h.get("x-ratelimit-reset") ? new Date(Number(h.get("x-ratelimit-reset")) * 1000).toISOString() : "soon"}); set GITHUB_TOKEN`
        : " — GitHub refused the request (check the token's validity)";
  } else if (h.get("server")?.toLowerCase() === "cloudflare" && (res.status === 403 || res.status === 503)) {
    const mitigated = h.get("cf-mitigated");
    const code = /error code:\s*(\d+)/i.exec(body)?.[1];
    hint = ` — blocked by Cloudflare${mitigated ? ` (cf-mitigated: ${mitigated})` : ""}${code ? ` (error ${code})` : ""}${h.get("cf-ray") ? `, ray ${h.get("cf-ray")}` : ""}; check Security → Events for ${host} (Bot Fight Mode cannot be bypassed by WAF skip rules)`;
  } else if (body) {
    hint = ` — ${body.replace(/\s+/g, " ").trim().slice(0, 120)}`;
  }
  return `HTTP ${res.status} for ${url}${hint}`;
}

async function json<T>(url: string, headers: Record<string, string>): Promise<{ data: T; res: Response }> {
  const res = await request(url, { headers });
  if (!res.ok) throw new Error(await describeFailure(res, url));
  return { data: (await res.json()) as T, res };
}

const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : 0);

function assertRepoList(data: unknown, host: Host): Record<string, unknown>[] {
  if (!Array.isArray(data) || !data.every((r) => r && typeof r.name === "string" && typeof r.html_url === "string"))
    throw new Error(`unexpected ${host} repo list shape`);
  return data;
}

// ── GitHub ──────────────────────────────────────────────────────────
async function githubRepos(): Promise<RawRepo[]> {
  const { api, owner, web } = SOURCES.github;
  const out: RawRepo[] = [];
  let url: string | null = `${api}/users/${owner}/repos?type=owner&per_page=100&sort=full_name`;
  for (let page = 0; url; page++) {
    if (page >= MAX_PAGES) throw new Error(`GitHub pagination exceeded ${MAX_PAGES} pages`);
    const { data, res }: { data: unknown; res: Response } = await json<unknown>(url, ghHeaders());
    for (const r of assertRepoList(data, "github")) {
      if (!str(r.html_url)!.startsWith(`${web}/`)) continue;
      out.push({
        host: "github",
        owner,
        name: r.name as string,
        url: r.html_url as string,
        description: str(r.description),
        homepage: str(r.homepage),
        language: str(r.language),
        stars: num(r.stargazers_count),
        forks: num(r.forks_count),
        archived: r.archived === true,
        fork: r.fork === true,
        private: r.private !== false,
        defaultBranch: str(r.default_branch) ?? "main",
        pushedAt: str(r.pushed_at),
      });
    }
    // follow rel="next" only on the same API host
    const next: string | null = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get("link") ?? "")?.[1] ?? null;
    url = next && new URL(next).origin === new URL(api).origin ? next : null;
  }
  return out;
}

async function githubPinned(): Promise<string[]> {
  if (!TOKEN || tokenRejected) {
    if (!TOKEN) warn("no GITHUB_TOKEN — featured uses FALLBACK_PINNED (data/projects.ts)");
    return FALLBACK_PINNED;
  }
  const query = `query($login:String!){user(login:$login){pinnedItems(first:6,types:REPOSITORY){nodes{...on Repository{name owner{login}}}}}}`;
  try {
    const res = await request(`${SOURCES.github.api}/graphql`, {
      method: "POST",
      headers: { ...ghHeaders("application/json"), "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { login: SOURCES.github.owner } }),
    });
    if (!res.ok) throw new Error(await describeFailure(res, `${SOURCES.github.api}/graphql`));
    const body = (await res.json()) as { data?: { user?: { pinnedItems?: { nodes?: { name?: string }[] } } }; errors?: unknown };
    const nodes = body.data?.user?.pinnedItems?.nodes;
    if (!Array.isArray(nodes)) throw new Error(JSON.stringify(body.errors ?? "no data"));
    return nodes.map((n) => n.name).filter((n): n is string => typeof n === "string");
  } catch (err) {
    warn(`pinned repos unavailable (${(err as Error).message}) — using FALLBACK_PINNED`);
    return FALLBACK_PINNED;
  }
}

// ── Forgejo ─────────────────────────────────────────────────────────
async function forgejoRepos(): Promise<RawRepo[]> {
  const { api, owner, web } = SOURCES.forgejo;
  const limit = 50;
  const out: RawRepo[] = [];
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) throw new Error(`Forgejo pagination exceeded ${MAX_PAGES} pages`);
    const { data } = await json<unknown>(`${api}/users/${owner}/repos?limit=${limit}&page=${page}`, fjHeaders);
    const list = assertRepoList(data, "forgejo");
    for (const r of list) {
      if (!str(r.html_url)!.startsWith(`${web}/`)) continue;
      out.push({
        host: "forgejo",
        owner,
        name: r.name as string,
        url: r.html_url as string,
        description: str(r.description),
        homepage: str(r.website),
        language: str(r.language) || null,
        stars: num(r.stars_count),
        forks: num(r.forks_count),
        archived: r.archived === true,
        fork: r.fork === true,
        private: r.private !== false || r.internal === true,
        defaultBranch: str(r.default_branch) ?? "main",
        pushedAt: str(r.updated_at),
      });
    }
    if (list.length < limit) break;
  }
  return out;
}

// ── per-repo details ────────────────────────────────────────────────
async function languages(r: RawRepo): Promise<Record<string, number>> {
  const url =
    r.host === "github"
      ? `${SOURCES.github.api}/repos/${r.owner}/${r.name}/languages`
      : `${SOURCES.forgejo.api}/repos/${r.owner}/${r.name}/languages`;
  try {
    const { data } = await json<Record<string, unknown>>(url, r.host === "github" ? ghHeaders() : fjHeaders);
    return Object.fromEntries(Object.entries(data).filter((e): e is [string, number] => typeof e[1] === "number"));
  } catch (err) {
    warn(`languages for ${r.host}/${r.name}: ${(err as Error).message}`);
    return {};
  }
}

const README_RE = /^readme(\.(md|markdown))?$/i;

/** README markdown + the directory it lives in (for relative links). */
async function readmeSource(r: RawRepo): Promise<{ md: string; dir: string } | null> {
  try {
    if (r.host === "github") {
      const readmeUrl = `${SOURCES.github.api}/repos/${r.owner}/${r.name}/readme`;
      const res = await request(readmeUrl, { headers: ghHeaders() });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(await describeFailure(res, readmeUrl));
      const body = (await res.json()) as { name?: string; path?: string; content?: string; encoding?: string };
      if (!body.name || !README_RE.test(body.name) || body.encoding !== "base64" || !body.content) return null;
      const bytes = Uint8Array.from(atob(body.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
      return { md: new TextDecoder().decode(bytes), dir: (body.path ?? "").split("/").slice(0, -1).join("/") };
    }
    const base = `${SOURCES.forgejo.api}/repos/${r.owner}/${r.name}`;
    const { data } = await json<unknown>(`${base}/contents?ref=${encodeURIComponent(r.defaultBranch)}`, fjHeaders);
    if (!Array.isArray(data)) return null;
    const entry = data.find((e) => e?.type === "file" && typeof e.name === "string" && README_RE.test(e.name));
    if (!entry) return null;
    const rawUrl = `${base}/raw/${encodeURIComponent(entry.name)}?ref=${encodeURIComponent(r.defaultBranch)}`;
    const res = await request(rawUrl, { headers: { ...fjHeaders, Accept: "text/plain" } });
    if (!res.ok) throw new Error(await describeFailure(res, rawUrl));
    return { md: await res.text(), dir: "" };
  } catch (err) {
    warn(`README for ${r.host}/${r.name}: ${(err as Error).message}`);
    return null;
  }
}

// ── README rendering ────────────────────────────────────────────────
type HNode = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: HNode[]; value?: string };

function walk(node: HNode, fn: (n: HNode, parent: HNode | null) => void, parent: HNode | null = null) {
  fn(node, parent);
  node.children?.forEach((c) => walk(c, fn, node));
}
const textOf = (n: HNode): string => (n.type === "text" ? (n.value ?? "") : (n.children ?? []).map(textOf).join(""));

/** Relative links → the repo's web view, relative images → raw files, foreign images dropped. */
function rehypeRepoUrls(opts: { blob: string; raw: string; pid: string }) {
  const resolve = (u: string, base: string) => new URL(u.replace(/^\//, ""), `${base}/`).href;
  return (tree: HNode) => {
    walk(tree, (n, parent) => {
      if (n.type !== "element" || !n.properties) return;
      if (n.tagName === "a" && typeof n.properties.href === "string") {
        const href = n.properties.href;
        if (href.startsWith("#")) n.properties.href = `#${opts.pid}-${href.slice(1).toLowerCase()}`;
        else {
          if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) n.properties.href = resolve(href, opts.blob);
          n.properties.target = "_blank";
          n.properties.rel = ["noopener", "noreferrer"];
        }
      }
      if (n.tagName === "img") {
        const src = typeof n.properties.src === "string" ? n.properties.src : "";
        let abs: URL | null = null;
        try {
          abs = new URL(/^[a-z][a-z0-9+.-]*:/i.test(src) ? src : resolve(src, opts.raw));
        } catch {}
        if (abs && abs.protocol === "https:" && README_IMG_HOSTS.includes(abs.host)) {
          n.properties.src = abs.href;
          n.properties.loading = "lazy";
          n.properties.decoding = "async";
        } else if (parent?.children) {
          // shortcut: foreign images (badges, CDNs) are dropped, not proxied; widen README_IMG_HOSTS + CSP to keep more
          parent.children = parent.children.filter((c) => c !== n);
        }
      }
    });
  };
}

/** After sanitizing: demote headings under the panel's h3, drop a leading title h1, add page-unique ids. */
function rehypePanelHeadings(opts: { pid: string }) {
  return (tree: HNode) => {
    const firstEl = tree.children?.find((c) => c.type === "element");
    if (firstEl?.tagName === "h1") tree.children = tree.children!.filter((c) => c !== firstEl);
    const used = new Map<string, number>();
    walk(tree, (n) => {
      const m = n.type === "element" && /^h([1-6])$/.exec(n.tagName ?? "");
      if (!m) return;
      n.tagName = `h${Math.min(6, Number(m[1]) + 3)}`;
      const base = textOf(n).toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-") || "section";
      const k = used.get(base) ?? 0;
      used.set(base, k + 1);
      n.properties = { ...n.properties, id: `${opts.pid}-${k ? `${base}-${k}` : base}` };
    });
  };
}

function outlineOf(md: string): Readme["outline"] {
  const rows: Readme["outline"] = [];
  let inCode = false;
  for (const line of md.split("\n")) {
    const t = line.trim();
    if (t.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) rows.push({ kind: "c", len: t.length });
    else if (!t) rows.at(-1)?.kind !== "" && rows.push({ kind: "", len: 0 });
    else if (/^#{1,6}\s/.test(t)) rows.push({ kind: "h", len: t.length });
    else if (/^([-*+]|\d+\.)\s/.test(t)) rows.push({ kind: "l", len: t.length });
    else if (!t.startsWith("<")) rows.push({ kind: "p", len: t.length });
    if (rows.length >= 60) break;
  }
  return rows;
}

async function renderReadme(r: RawRepo, pid: string): Promise<Readme | undefined> {
  const src = await readmeSource(r);
  if (!src || !src.md.trim()) return undefined;
  const ref = encodeURIComponent(r.defaultBranch);
  const dir = src.dir ? `/${src.dir}` : "";
  const repoWeb = r.url.replace(/\/$/, "");
  const blob = r.host === "github" ? `${repoWeb}/blob/${ref}${dir}` : `${repoWeb}/src/branch/${ref}${dir}`;
  const raw =
    r.host === "github"
      ? `https://raw.githubusercontent.com/${r.owner}/${r.name}/${ref}${dir}`
      : `${repoWeb}/raw/branch/${ref}${dir}`;

  let md = src.md;
  const truncated = md.length > README_MAX;
  if (truncated) md = md.slice(0, md.lastIndexOf("\n", README_MAX));

  const processor = await createMarkdownProcessor({
    syntaxHighlight: false,
    rehypePlugins: [
      rehypeRaw,
      [rehypeSanitize, { ...defaultSchema, clobberPrefix: `${pid}-` }],
      // after sanitize so target/rel survive; it only writes vetted URLs
      [rehypeRepoUrls, { blob, raw, pid }],
      [rehypePanelHeadings, { pid }],
    ],
  });
  try {
    const { code } = await processor.render(md);
    if (!code.trim()) return undefined; // title-only README
    return { html: code, lines: md.split("\n").length, outline: outlineOf(md), truncated, url: r.url };
  } catch (err) {
    warn(`README render for ${r.host}/${r.name}: ${(err as Error).message}`);
    return undefined;
  }
}

/** Run fn over items with at most n in flight (keeps API bursts polite). */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  }));
}

let cached: Promise<Placement> | undefined;

export function getProjects(): Promise<Placement> {
  cached ??= (async () => {
    validateConfig();
    const settle = async (host: Host, p: Promise<RawRepo[]>) => {
      try {
        return await p;
      } catch (err) {
        warn(`${host} discovery failed (${(err as Error).message}) — building without ${host} repos`);
        return [];
      }
    };
    const [gh, fj, pinned] = await Promise.all([
      settle("github", githubRepos()),
      settle("forgejo", forgejoRepos()),
      githubPinned(),
    ]);
    const all = [...gh, ...fj];

    // first pass places repos; details are fetched only for what renders
    const first = resolveProjects(all, pinned);
    const primaries = new Map<string, RawRepo>();
    for (const p of first.projects) {
      const src = p.sources[0];
      const raw = src && all.find((r) => r.host === src.host && r.url === src.url);
      if (raw) primaries.set(p.id, raw);
    }
    const readmes = new Map<string, Readme>();
    await pool([...primaries.entries()], 6, async ([pid, raw]) => {
      const [langs, readme] = await Promise.all([languages(raw), renderReadme(raw, pid)]);
      raw.languages = langs;
      if (readme) readmes.set(pid, readme);
    });

    const placed = resolveProjects(all, pinned);
    for (const p of placed.projects) {
      const readme = readmes.get(p.id);
      if (readme) p.readme = readme;
    }
    if (placed.unmapped.length)
      warn(`not in CATEGORY_OF, shown under misc/: ${placed.unmapped.join(", ")}`);
    console.info(
      `[projects] ${placed.projects.length} projects (github ${gh.length}, forgejo ${fj.length} repos; pinned: ${pinned.join(", ") || "none"})`
    );
    return placed;
  })();
  return cached;
}
