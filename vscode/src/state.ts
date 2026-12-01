// Shared state: the catalog, the installed-games cache, the scanned game, the active mod project.
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { Catalog } from "./pure/catalog";
import { Ump } from "./ump";

export interface Game { name: string; store: string | null; appid: string | null; path: string; workshop?: string | null }
export interface ScanReport {
  name: string; store: string | null; appid: string | null; path: string;
  engine: { key: string; label: string; confidence?: number; evidence?: string[]; [k: string]: unknown };
  anti_cheat: string[]; mod_loaders_installed: string[]; mod_folders: string[];
  saves: unknown; executables: Record<string, unknown>; routes: { route?: string; name?: string; playbook?: string; why?: string; [k: string]: unknown }[];
  warnings: string[]; playbook: string; host?: unknown; [k: string]: unknown;
}
export interface ModProject { root: string; marker?: { template?: string; name?: string; created?: string }; modlog?: string }

export class State {
  catalog: Catalog | undefined;
  games: Game[] = [];
  scans = new Map<string, ScanReport>();
  project: ModProject | undefined;
  falSpend = 0;
  readonly changed = new vscode.EventEmitter<"catalog" | "games" | "scan" | "project" | "spend">();

  constructor(readonly ctx: vscode.ExtensionContext, readonly ump: Ump) {
    ctx.subscriptions.push(this.changed);
    this.falSpend = ctx.workspaceState.get<number>("falSpend", 0);
  }

  async loadCatalog(refresh: boolean): Promise<Catalog> {
    this.catalog = await this.ump.loadCatalog(refresh);
    this.changed.fire("catalog");
    return this.catalog;
  }

  async refreshGames(): Promise<Game[]> {
    const g = await this.ump.runJson<Game[]>(["scan", "--list", "--json"]);
    this.games = (g ?? []).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    this.changed.fire("games");
    return this.games;
  }

  async scan(game: string): Promise<ScanReport | undefined> {
    const r = await this.ump.runJson<ScanReport>(["scan", game, "--json"]);
    if (r) { this.scans.set(r.name, r); this.changed.fire("scan"); }
    return r;
  }

  addSpend(usd: number): void {
    this.falSpend += usd;
    void this.ctx.workspaceState.update("falSpend", this.falSpend);
    this.changed.fire("spend");
  }

  resetSpend(): void { this.falSpend = 0; void this.ctx.workspaceState.update("falSpend", 0); this.changed.fire("spend"); }

  /** Nearest folder (from the active file upward, then workspace roots) with .ump-mod or MODLOG.md. */
  async detectProject(): Promise<ModProject | undefined> {
    const starts: string[] = [];
    const active = vscode.window.activeTextEditor?.document.uri;
    if (active?.scheme === "file") starts.push(path.dirname(active.fsPath));
    for (const f of vscode.workspace.workspaceFolders ?? []) starts.push(f.uri.fsPath);
    const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    let found: string | undefined;
    for (const s of starts) {
      let d = s;
      while (true) {
        if (fs.existsSync(path.join(d, ".ump-mod")) || fs.existsSync(path.join(d, "MODLOG.md"))) { found = d; break; }
        const up = path.dirname(d);
        if (up === d || !roots.some((r) => d.startsWith(r))) break;
        d = up;
      }
      if (found) break;
    }
    if (!found) {
      const hits = await vscode.workspace.findFiles("**/{.ump-mod,MODLOG.md}", "**/{node_modules,.git,knowledge,examples}/**", 5);
      if (hits.length) found = path.dirname(hits[0].fsPath);
    }
    const prev = this.project?.root;
    if (found) {
      let marker: ModProject["marker"];
      try { marker = JSON.parse(fs.readFileSync(path.join(found, ".ump-mod"), "utf8")); } catch { marker = undefined; }
      const modlog = fs.existsSync(path.join(found, "MODLOG.md")) ? path.join(found, "MODLOG.md") : undefined;
      this.project = { root: found, marker, modlog };
    } else {
      this.project = undefined;
    }
    void vscode.commands.executeCommand("setContext", "universalModder.isModProject", !!this.project);
    if (prev !== this.project?.root) this.changed.fire("project");
    return this.project;
  }

  projectRoot(): string | undefined {
    return this.project?.root ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  modlogTail(lines: number): string {
    if (!this.project?.modlog) return "";
    try {
      const all = fs.readFileSync(this.project.modlog, "utf8").split(/\r?\n/);
      return all.slice(-lines).join("\n");
    } catch { return ""; }
  }
}
