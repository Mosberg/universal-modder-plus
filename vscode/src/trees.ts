// Sidebar tree views: mod project, games, running processes, knowledge base, templates, skills & agents, backups.
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { BackupRow, frontMatter, parseBackupList, parsePs, parseTemplates, ProcRow, TemplateRow } from "./pure/parse";
import { Game, State } from "./state";
import { cfg } from "./ump";

export class Item extends vscode.TreeItem {
  children?: Item[];
  data?: unknown;
  constructor(label: string, collapsible = vscode.TreeItemCollapsibleState.None) { super(label, collapsible); }
}

function item(label: string, opts: Partial<Item> & { icon?: string; ctx?: string; cmd?: vscode.Command; kids?: Item[] } = {}): Item {
  const it = new Item(label, opts.kids ? (opts.collapsibleState ?? vscode.TreeItemCollapsibleState.Collapsed) : vscode.TreeItemCollapsibleState.None);
  if (opts.icon) it.iconPath = new vscode.ThemeIcon(opts.icon);
  if (opts.ctx) it.contextValue = opts.ctx;
  if (opts.cmd) it.command = opts.cmd;
  if (opts.kids) it.children = opts.kids;
  for (const k of ["description", "tooltip", "data", "resourceUri", "id"] as const) {
    if (opts[k] !== undefined) (it as unknown as Record<string, unknown>)[k] = opts[k];
  }
  return it;
}

const open = (file: string): vscode.Command => ({ command: "vscode.open", title: "Open", arguments: [vscode.Uri.file(file)] });

abstract class Tree implements vscode.TreeDataProvider<Item> {
  protected readonly emitter = new vscode.EventEmitter<Item | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  protected roots: Item[] | undefined;
  refresh(): void { this.roots = undefined; this.emitter.fire(undefined); }
  getTreeItem(e: Item): Item { return e; }
  async getChildren(e?: Item): Promise<Item[]> {
    if (e) return e.children ?? [];
    if (!this.roots) this.roots = await this.build();
    return this.roots;
  }
  protected abstract build(): Promise<Item[]>;
}

export class ProjectTree extends Tree {
  constructor(private readonly st: State) { super(); }
  protected async build(): Promise<Item[]> {
    const p = this.st.project;
    if (!p) return [];
    const kids: Item[] = [];
    if (p.modlog) {
      const tail = this.st.modlogTail(400).split(/\r?\n/).filter((l) => /^- \d{4}-\d{2}-\d{2}/.test(l)).slice(-8).reverse();
      kids.push(item("MODLOG.md", { icon: "notebook", ctx: "modlog", cmd: open(p.modlog), description: `${tail.length} recent entries`,
        kids: tail.map((l) => item(l.replace(/^- /, ""), { icon: "debug-breakpoint-log-unverified", tooltip: l })) , collapsibleState: vscode.TreeItemCollapsibleState.Expanded }));
    }
    if (p.marker?.template) kids.push(item(`template: ${p.marker.template}`, { icon: "symbol-class", description: p.marker.created }));
    for (const f of ["README.md", "VERIFY.md", "STATUS.md", "HANDOFF.md", "MODDING_PLAN.md"]) {
      const fp = path.join(p.root, f);
      if (fs.existsSync(fp)) kids.push(item(f, { icon: "markdown", cmd: open(fp) }));
    }
    const manifests = ["assets/gen/fal_manifest.jsonl", "assets/gen/comfy_manifest.jsonl"].map((m) => path.join(p.root, m)).filter((m) => fs.existsSync(m));
    for (const m of manifests) {
      const n = fs.readFileSync(m, "utf8").split(/\r?\n/).filter(Boolean).length;
      kids.push(item(path.basename(m), { icon: "graph", description: `${n} generations`, cmd: open(m) }));
    }
    kids.push(item("Publish check", { icon: "shield", cmd: { command: "universalModder.publishCheck", title: "" } }));
    kids.push(item("Verifier brief", { icon: "verified", cmd: { command: "universalModder.createVerifyBrief", title: "" } }));
    return [item(path.basename(p.root), { icon: "folder-library", ctx: "projectRoot", description: p.root, kids, collapsibleState: vscode.TreeItemCollapsibleState.Expanded })];
  }
}

export class GamesTree extends Tree {
  private loaded = false;
  constructor(private readonly st: State) { super(); }
  protected async build(): Promise<Item[]> {
    if (!this.loaded && cfg<boolean>("games.scanOnStartup", true)) { this.loaded = true; await this.st.refreshGames(); }
    return this.st.games.map((g) => {
      const scan = this.st.scans.get(g.name);
      const kids: Item[] = [];
      if (scan) {
        kids.push(item(`engine: ${scan.engine?.label ?? scan.engine?.key}`, { icon: "chip" }));
        kids.push(item(`anti-cheat: ${scan.anti_cheat.length ? scan.anti_cheat.join(", ") : "none found"}`, { icon: scan.anti_cheat.length ? "warning" : "pass" }));
        if (scan.mod_loaders_installed.length) kids.push(item(`loaders: ${scan.mod_loaders_installed.join(", ")}`, { icon: "extensions" }));
        scan.routes.slice(0, 4).forEach((r, i) => kids.push(item(`${i + 1}. ${String(r.route ?? r.name ?? "route")}`, { icon: "milestone", tooltip: String(r.why ?? ""), description: String(r.playbook ?? "") })));
        for (const w of scan.warnings.slice(0, 5)) kids.push(item(w.slice(0, 80), { icon: "alert", tooltip: w }));
      }
      return item(g.name, {
        icon: scan?.anti_cheat.length ? "shield" : "game", ctx: "game", data: g,
        description: `${g.store ?? ""} ${g.appid ?? ""}`.trim(), tooltip: g.path, kids: scan ? kids : undefined,
        collapsibleState: scan ? vscode.TreeItemCollapsibleState.Expanded : undefined,
      });
    });
  }
}

export class ProcessTree extends Tree {
  rows: ProcRow[] = [];
  constructor(private readonly st: State) { super(); }
  protected async build(): Promise<Item[]> {
    if (process.platform !== "win32" && !cfg<string>("wslDistro", "") && !fs.existsSync("/proc/sys/fs/binfmt_misc/WSLInterop")) return [];
    const r = await this.st.ump.run(["win", "ps"], { quiet: true });
    this.rows = r.code === 0 ? parsePs(r.stdout) : [];
    return this.rows.map((p) => item(p.name, { icon: "window", ctx: "process", data: p, description: `${p.pid}  ${p.title}`, tooltip: `${p.title}\npid ${p.pid}` }));
  }
}

interface NoteRow { path: string; title: string; game?: string; engine?: string; route?: string; status?: string; kind?: string }

export class KnowledgeTree extends Tree {
  search: { query: string; rows: NoteRow[] } | undefined;
  constructor(private readonly st: State) { super(); }
  knowledgeDir(): string | undefined {
    const tk = this.st.ump.toolkit();
    const d = tk ? path.join(tk, "knowledge") : undefined;
    return d && fs.existsSync(d) ? d : undefined;
  }
  noteItem(n: NoteRow): Item {
    const kd = this.knowledgeDir();
    const icon = n.status === "working" || n.status === "released" ? "pass" : n.status === "abandoned" ? "error" : n.status === "in-progress" ? "sync" : "note";
    return item(n.title, { icon, ctx: "note", data: n, description: [n.engine, n.route, n.status].filter(Boolean).join(" · "), tooltip: n.path,
      cmd: kd ? open(path.join(kd, n.path)) : { command: "universalModder.kbOpenNote", title: "", arguments: [n.path] } });
  }
  protected async build(): Promise<Item[]> {
    const out: Item[] = [];
    if (this.search) {
      out.push(item(`Search: ${this.search.query}`, { icon: "search", description: `${this.search.rows.length} notes`,
        kids: this.search.rows.map((n) => this.noteItem(n)), collapsibleState: vscode.TreeItemCollapsibleState.Expanded }));
    }
    const kd = this.knowledgeDir();
    if (kd && fs.existsSync(path.join(kd, "index.json"))) {
      const idx = JSON.parse(fs.readFileSync(path.join(kd, "index.json"), "utf8")) as NoteRow[];
      const games = new Map<string, NoteRow[]>();
      const tech: NoteRow[] = [];
      for (const n of idx) {
        if (n.kind === "technique") tech.push(n);
        else { const g = n.game ?? "?"; games.set(g, [...(games.get(g) ?? []), n]); }
      }
      out.push(item("Games", { icon: "game", description: `${games.size}`,
        kids: [...games.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, ns]) => item(g, { icon: "folder", description: `${ns.length}`, kids: ns.map((n) => this.noteItem(n)) })) }));
      out.push(item("Techniques", { icon: "tools", description: `${tech.length}`, kids: tech.map((n) => this.noteItem(n)) }));
    }
    return out;
  }
}

export class TemplatesTree extends Tree {
  rows: TemplateRow[] = [];
  constructor(private readonly st: State) { super(); }
  protected async build(): Promise<Item[]> {
    const r = await this.st.ump.run(["mod", "templates"], { quiet: true });
    this.rows = r.code === 0 ? parseTemplates(r.stdout) : [];
    return this.rows.map((t) => item(t.name, { icon: "symbol-class", ctx: "template", data: t, description: t.loader, tooltip: t.description }));
  }
}

export class ToolkitTree extends Tree {
  constructor(private readonly st: State) { super(); }
  private mdItems(dir: string, ctx: string, icon: string, nameOf: (f: string) => string, fileOf: (f: string) => string): Item[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).sort().filter((f) => fs.existsSync(fileOf(f))).map((f) => {
      const file = fileOf(f);
      const fm = frontMatter(fs.readFileSync(file, "utf8"));
      const desc = typeof fm.description === "string" ? fm.description : "";
      return item(nameOf(f), { icon, ctx, data: { name: nameOf(f), file }, tooltip: desc, description: desc.slice(0, 60), cmd: open(file) });
    });
  }
  protected async build(): Promise<Item[]> {
    const tk = this.st.ump.toolkit();
    if (!tk || !fs.existsSync(tk)) return [];
    const skills = this.mdItems(path.join(tk, "skills"), "skill", "book", (f) => f, (f) => path.join(tk, "skills", f, "SKILL.md"));
    const agents = this.mdItems(path.join(tk, "agents"), "agent", "person", (f) => f.replace(/\.md$/, ""), (f) => path.join(tk, "agents", f));
    const playDir = path.join(tk, "skills", "mod-any-game", "references", "engines");
    const playbooks = fs.existsSync(playDir) ? fs.readdirSync(playDir).sort().map((f) => item(f.replace(/\.md$/, ""), { icon: "file-text", cmd: open(path.join(playDir, f)) })) : [];
    const exDir = path.join(tk, "examples");
    const examples = fs.existsSync(exDir) ? fs.readdirSync(exDir).sort().map((f) => {
      const readme = path.join(exDir, f, "README.md");
      return item(f, { icon: "file-code", cmd: fs.existsSync(readme) ? open(readme) : undefined });
    }) : [];
    const hooks: Item[] = [];
    const hj = path.join(tk, "hooks", "hooks.json");
    if (fs.existsSync(hj)) {
      try {
        const h = JSON.parse(fs.readFileSync(hj, "utf8")).hooks as Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
        for (const [ev, list] of Object.entries(h)) for (const e of list) for (const x of e.hooks)
          hooks.push(item(ev, { icon: "zap", description: `${e.matcher ?? ""} → ${path.basename(x.command.split(" ")[1]?.replace(/"/g, "") ?? x.command)}`, tooltip: x.command, cmd: open(hj) }));
      } catch { /* malformed hooks.json: the schema flags it */ }
    }
    const guardOn = cfg<boolean>("guard.enabled", true);
    hooks.push(item(`guard in VS Code terminals: ${guardOn ? "on" : "off"}`, { icon: guardOn ? "shield" : "circle-slash", cmd: { command: "universalModder.toggleGuard", title: "" } }));
    hooks.push(item(`commit guard scope: ${cfg<string>("guard.publishScope", "mod")}`, { icon: "git-commit", cmd: { command: "universalModder.setPublishGuard", title: "" } }));
    return [
      item("Skills", { icon: "book", description: `${skills.length}`, kids: skills, collapsibleState: vscode.TreeItemCollapsibleState.Expanded }),
      item("Agents", { icon: "organization", description: `${agents.length}`, kids: agents, collapsibleState: vscode.TreeItemCollapsibleState.Expanded }),
      item("Hooks & guard", { icon: "shield", kids: hooks }),
      item("Engine playbooks", { icon: "library", description: `${playbooks.length}`, kids: playbooks }),
      item("Examples", { icon: "beaker", description: `${examples.length}`, kids: examples }),
    ];
  }
}

export class BackupsTree extends Tree {
  rows: BackupRow[] = [];
  constructor(private readonly st: State) { super(); }
  protected async build(): Promise<Item[]> {
    const r = await this.st.ump.run(["backup", "list"], { quiet: true });
    this.rows = r.code === 0 ? parseBackupList(r.stdout) : [];
    const byName = new Map<string, BackupRow[]>();
    for (const b of this.rows) byName.set(b.name, [...(byName.get(b.name) ?? []), b]);
    return [...byName.entries()].map(([name, list]) => item(name, { icon: "archive", description: `${list.length} snapshots`, tooltip: list[0]?.source,
      kids: list.slice().reverse().map((b) => item(b.snapshot, { icon: "history", ctx: "backup", data: b, description: `${b.files} files ${b.note}`, tooltip: b.source })) }));
  }
}

export function gameFromItem(x: unknown): Game | undefined {
  return x instanceof Item ? (x.data as Game) : undefined;
}
