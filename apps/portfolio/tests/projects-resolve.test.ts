/* For more details, see docs/portfolio/implementation-notes.md#src-lib-projects-resolve-ts-note-1. */
/**
 * Placement self-check against the real editorial config (data/projects.ts).
 * Run: bun test apps/portfolio/tests (kept outside src/ so tsc doesn't need bun:test types)
 */
import { expect, test } from "bun:test";
import { resolveProjects, safeLiveUrl, langShares, type RawRepo } from "../src/lib/projects-resolve";

const NOW = Date.parse("2026-12-06T00:00:00Z");
const repo = (o: Partial<RawRepo> & Pick<RawRepo, "name">): RawRepo => ({
  host: "github",
  owner: "akibh-dev",
  url: `https://github.com/akibh-dev/${o.name}`,
  description: null,
  homepage: null,
  language: "TypeScript",
  stars: 0,
  forks: 0,
  archived: false,
  fork: false,
  private: false,
  defaultBranch: "main",
  pushedAt: "2026-12-01T00:00:00Z",
  ...o,
});

const fixture: RawRepo[] = [
  repo({ name: "akiblog", homepage: "https://akibh.dev" }),
  repo({ name: "notice-board" }),
  repo({ name: "rustlings", fork: true }), // fork → hidden
  repo({ name: "akibh-dev" }), // EXCLUDE → hidden
  repo({ name: "secret", private: true }), // private → hidden
  repo({ name: "SmartHaat", archived: true, stars: 5 }), // ARCHIVED + mirror
  repo({ name: "SmartHaat", host: "forgejo", owner: "akib", url: "https://git.akibh.dev/akib/SmartHaat", stars: 1 }),
  repo({ name: "blockflow", homepage: "https://git.akibh.dev/akib/blockflow" }), // mirror, forgejo primary
  repo({ name: "blockflow", host: "forgejo", owner: "akib", url: "https://git.akibh.dev/akib/blockflow" }),
  repo({ name: "brand-new-thing", pushedAt: "2025-01-01T00:00:00Z" }), // unmapped → misc
  repo({ name: "pokedex", host: "forgejo", owner: "akib", url: "https://git.akibh.dev/akib/pokedex" }),
  repo({ name: "pokedex" }), // same name, not a mirror → separate, suffixed
];

test("placement follows the editorial rules", () => {
  const { projects, groups, unmapped } = resolveProjects(fixture, ["blockflow", "SmartHaat", "akiblog"], NOW);
  const byName = (n: string) => projects.filter((p) => p.name.toLowerCase() === n.toLowerCase());

  for (const hidden of ["rustlings", "akibh-dev", "secret"]) expect(byName(hidden)).toHaveLength(0);

  // featured in pin order; ARCHIVED beats the SmartHaat pin
  expect(projects.filter((p) => p.group === "featured").map((p) => p.name)).toEqual(["blockflow", "akiblog"]);
  expect(byName("SmartHaat")[0]!.group).toBe("archive");

  // mirrors merge into one project with the configured primary first
  expect(byName("blockflow")).toHaveLength(1);
  expect(byName("blockflow")[0]!.sources.map((s) => s.host)).toEqual(["forgejo", "github"]);
  expect(byName("SmartHaat")[0]!.sources.map((s) => s.stars)).toEqual([5, 1]); // never summed

  // homepage pointing at a code host is not a live site
  expect(byName("blockflow")[0]!.liveUrl).toBeUndefined();
  expect(byName("akiblog")[0]!.liveUrl).toBe("https://akibh.dev/");

  // unmapped → misc, reported; manual entry present
  expect(byName("brand-new-thing")[0]!.group).toBe("misc");
  expect(unmapped).toContain("brand-new-thing");
  expect(byName("e-code-verifier")[0]!.sources).toHaveLength(0);

  // same-name non-mirrors stay separate with unique ids + labels
  const dex = byName("pokedex");
  expect(dex).toHaveLength(2);
  expect(new Set(dex.map((p) => p.id)).size).toBe(2);
  expect(dex.map((p) => p.file).sort()).toEqual(["pokedex@forgejo.md", "pokedex@github.md"]);

  // folder order + activity
  expect(groups[0]).toBe("featured");
  expect(groups.at(-1)).toBe("archive");
  expect(byName("notice-board")[0]!.active).toBe(true);
  expect(byName("brand-new-thing")[0]!.active).toBe(false);
});

test("url + language helpers", () => {
  expect(safeLiveUrl("http://insecure.example")).toBeUndefined();
  expect(safeLiveUrl("javascript:alert(1)")).toBeUndefined();
  expect(safeLiveUrl("https://board.akibh.dev/")).toBe("https://board.akibh.dev/");
  const l = langShares({ A: 90, B: 9, C: 0.5, D: 0.5 }, 2);
  expect(l.map((x) => x.name)).toEqual(["A", "B", "Other"]);
});
