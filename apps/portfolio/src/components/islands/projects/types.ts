/* For more details, see docs/portfolio/implementation-notes.md#src-components-islands-projects-types-ts-note-1. */
/**
 * Workspace-side helpers. The project shape itself is the canonical
 * Project from lib/projects-resolve.ts (one type for workspace, terminal
 * and llms.txt). Type-only import: nothing build-only reaches the browser.
 */
export type { Project as ProjectFile, Placement } from "../../../lib/projects-resolve";

/** GitHub linguist colors for the languages these repos actually use. */
const LANG_COLOR: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Astro: "#ff5a03",
  Kotlin: "#A97BFF",
  Java: "#b07219",
  Vue: "#41b883",
  Go: "#00ADD8",
  C: "#555555",
  "C++": "#f34b7d",
  Rust: "#dea584",
  Dart: "#00B4AB",
  HTML: "#e34c26",
  CSS: "#663399",
  SCSS: "#c6538c",
  Shell: "#89e051",
  Dockerfile: "#384d54",
  HCL: "#844FBA",
  "Jupyter Notebook": "#DA5B0B",
  TeX: "#3D6117",
  MDX: "#fcb32c",
};
export const langColor = (name: string) => LANG_COLOR[name] ?? "#9ca3af";

/** "GitHub" / "Forgejo" for labels. */
export const HOST_LABEL = { github: "GitHub", forgejo: "Forgejo" } as const;
