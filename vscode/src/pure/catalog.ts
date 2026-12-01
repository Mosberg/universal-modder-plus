// The ump command catalog: every group, command and option, as dumped by python/ump_catalog.py.

export interface CatalogArg {
  dest: string;
  flags: string[];
  positional: boolean;
  kind: "flag" | "count" | "list" | "value";
  required: boolean;
  nargs: string | number | null;
  choices: string[] | null;
  default: string | number | boolean | null;
  type: string | null;
  help: string;
  metavar: string | null;
}

export interface CatalogNode {
  description: string;
  usage: string;
  help?: string;
  args: CatalogArg[];
  commands: Record<string, CatalogNode>;
}

export interface Catalog {
  version: string;
  groups: Record<string, CatalogNode>;
  failed?: Record<string, string>;
}

export interface CatalogEntry {
  path: string[]; // e.g. ["fal", "key", "set"]
  node: CatalogNode;
}

/** Every runnable command (leaf), depth first: ["scan"], ["fal","sprite"], ["fal","key","set"], ... */
export function leaves(catalog: Catalog): CatalogEntry[] {
  const out: CatalogEntry[] = [];
  const walk = (path: string[], node: CatalogNode) => {
    const subs = Object.entries(node.commands ?? {});
    if (subs.length === 0) out.push({ path, node });
    for (const [name, child] of subs) walk([...path, name], child);
  };
  for (const [g, node] of Object.entries(catalog.groups)) walk([g], node);
  return out;
}

export function find(catalog: Catalog, path: string[]): CatalogNode | undefined {
  let node: CatalogNode | undefined = catalog.groups[path[0]];
  for (const p of path.slice(1)) node = node?.commands?.[p];
  return node;
}

export type FormValue = string | number | boolean | string[] | undefined | null;

/** Turn form values (keyed by dest) into ump arguments for one command. Throws on a missing required value. */
export function buildArgs(path: string[], node: CatalogNode, values: Record<string, FormValue>): string[] {
  const args = [...path];
  const positionals: string[] = [];
  for (const a of node.args) {
    const v = values[a.dest];
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) {
      if (a.required) throw new Error(`${a.positional ? a.dest : a.flags[0]} is required`);
      continue;
    }
    if (a.positional) {
      if (Array.isArray(v)) positionals.push(...v.map(String));
      else positionals.push(String(v));
      continue;
    }
    const flag = a.flags.find((f) => f.startsWith("--")) ?? a.flags[0];
    if (a.kind === "flag") {
      if (v === true || v === "true") args.push(flag);
    } else if (a.kind === "count") {
      for (let i = 0; i < Number(v); i++) args.push(flag);
    } else if (a.kind === "list") {
      const items = Array.isArray(v) ? v : String(v).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (a.nargs === "*" || a.nargs === "+") args.push(flag, ...items);
      else for (const it of items) args.push(flag, it);
    } else {
      args.push(flag, String(v));
    }
  }
  // a positional value that starts with '-' must come after '--' so argparse doesn't read it as an option
  if (positionals.some((p) => p.startsWith("-"))) args.push("--");
  return [...args, ...positionals];
}

/** Commands that are long, interactive or need a person at the keyboard: run them in a terminal. */
export function prefersTerminal(path: string[]): boolean {
  const key = path.join(" ");
  return [
    "win record", "win drive", "kb pr", "fal key set", "sprixen key set", "voidless key set", "backup restore",
    "win setup", "kb sync",
  ].some((k) => key === k || key.startsWith(k + " "));
}

/** Commands that change files, the game, the machine, or spend money. Read-only ones can run without asking. */
export function isMutating(path: string[]): boolean {
  const ro = new Set([
    "scan", "kb search", "kb show", "kb check", "mod templates", "backup list", "backup diff", "win ps", "fal price",
    "fal search", "fal schema", "fal key status", "comfy status", "sprixen credits", "sprixen projects", "voidless credits",
    "voidless presets", "voidless asset", "sprite info", "video probe", "publish check", "fastfile list", "weapon get",
    "weapon diff",
  ]);
  return !ro.has(path.join(" "));
}
