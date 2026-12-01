// Everything commands, views, the studio, tools and the chat participant share.
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { sendLines, BridgeReply, normalizeCommand } from "./pure/bridge";
import { parseKbCheck, parsePublishCheck, Finding } from "./pure/parse";
import { State } from "./state";
import { BackupsTree, GamesTree, KnowledgeTree, ProcessTree, ProjectTree, TemplatesTree, ToolkitTree } from "./trees";
import { cfg, Ump } from "./ump";

export interface Trees {
  project: ProjectTree; games: GamesTree; processes: ProcessTree; knowledge: KnowledgeTree;
  templates: TemplatesTree; toolkit: ToolkitTree; backups: BackupsTree;
}

export class Services {
  readonly publishDiags = vscode.languages.createDiagnosticCollection("ump-publish");
  readonly kbDiags = vscode.languages.createDiagnosticCollection("ump-kb");
  readonly bridgeLog = new vscode.EventEmitter<{ sent: string; reply: BridgeReply }>();
  constructor(readonly ctx: vscode.ExtensionContext, readonly ump: Ump, readonly st: State, readonly trees: Trees) {
    ctx.subscriptions.push(this.publishDiags, this.kbDiags, this.bridgeLog);
  }

  /** Folder a mod command acts on: the detected project, else the first workspace folder. */
  modRoot(): string | undefined { return this.st.projectRoot(); }

  async pickFolder(title: string, def?: string): Promise<string | undefined> {
    const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, title, defaultUri: def ? vscode.Uri.file(def) : undefined });
    return r?.[0]?.fsPath;
  }

  async pickFile(title: string, filters?: Record<string, string[]>, def?: string): Promise<string | undefined> {
    const r = await vscode.window.showOpenDialog({ canSelectFiles: true, title, filters, defaultUri: def ? vscode.Uri.file(def) : undefined });
    return r?.[0]?.fsPath;
  }

  /** Ask for a game (QuickPick of installed games plus free text). */
  async pickGame(placeHolder = "Game name, Steam app id or install path"): Promise<string | undefined> {
    if (!this.st.games.length) await this.st.refreshGames();
    const def = cfg<string>("defaultGame", "");
    const items: (vscode.QuickPickItem & { value: string })[] = this.st.games.map((g) => ({ label: g.name, description: `${g.store ?? ""} ${g.appid ?? ""}`, detail: g.path, value: g.name }));
    const qp = vscode.window.createQuickPick<vscode.QuickPickItem & { value: string }>();
    qp.items = items; qp.placeholder = placeHolder; qp.value = def; qp.matchOnDetail = true;
    return new Promise((resolve) => {
      qp.onDidAccept(() => { const v = qp.selectedItems[0]?.value ?? qp.value.trim(); qp.hide(); resolve(v || undefined); });
      qp.onDidHide(() => { qp.dispose(); resolve(undefined); });
      qp.show();
    });
  }

  async pickProcess(): Promise<string | undefined> {
    const def = cfg<string>("window.process", "");
    if (def) return def;
    const scan = [...this.st.scans.values()].pop();
    const guess = scan ? Object.keys(scan.executables ?? {})[0]?.replace(/\.exe$/i, "") : undefined;
    return vscode.window.showInputBox({ prompt: "Game process or window (exe name regex)", value: guess ?? "", placeHolder: "Terraria" });
  }

  /** Resolve a setting path relative to the mod root. */
  inMod(rel: string): string {
    const root = this.modRoot() ?? process.cwd();
    return path.isAbsolute(rel) ? rel : path.join(root, rel);
  }

  async bridge(lines: string[], port?: number): Promise<BridgeReply[]> {
    const host = cfg<string>("bridge.host", "127.0.0.1");
    const p = port ?? cfg<number>("bridge.port", 7878);
    let norm: string[];
    try { norm = lines.map(normalizeCommand); }
    catch (e) { return lines.map(() => ({ ok: false, raw: "", error: `invalid command: ${(e as Error).message}`, ms: 0 })); }
    let replies: BridgeReply[];
    try { replies = await sendLines(host, p, norm, cfg<number>("bridge.timeoutMs", 10000)); }
    catch (e) { replies = []; norm.forEach(() => replies.push({ ok: false, raw: "", error: (e as Error).message, ms: 0 })); }
    // the game closed the connection early: one reply per line all the same
    while (replies.length < norm.length) replies.push({ ok: false, raw: "", error: "connection closed before a reply", ms: 0 });
    replies.forEach((r, i) => {
      this.bridgeLog.fire({ sent: norm[i], reply: r });
      this.ump.output.info(`bridge ${p} → ${norm[i]}  ⇐ ${r.ok ? r.raw : "ERROR " + r.error}`);
    });
    return replies;
  }

  /** Run `ump publish check` and put findings into Problems. */
  async publishCheck(folder: string, game?: string): Promise<{ code: number; summary: string; findings: Finding[] }> {
    const r = await this.ump.run(["publish", "check", folder, ...(game ? ["--game", game] : [])], { quiet: false });
    const { findings, summary } = parsePublishCheck(r.stdout);
    this.publishDiags.clear();
    if (cfg<boolean>("publish.problems", true)) {
      const byFile = new Map<string, vscode.Diagnostic[]>();
      for (const f of findings) {
        const file = f.file ? (path.isAbsolute(f.file) ? f.file : path.join(folder, f.file)) : path.join(folder, fs.existsSync(path.join(folder, "MODLOG.md")) ? "MODLOG.md" : ".");
        const d = new vscode.Diagnostic(new vscode.Range(Math.max(0, (1) - 1), 0, Math.max(0, (1) - 1), 999), f.message,
          f.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
        d.source = "ump publish";
        byFile.set(file, [...(byFile.get(file) ?? []), d]);
      }
      for (const [file, ds] of byFile) this.publishDiags.set(vscode.Uri.file(file), ds);
    }
    return { code: r.code, summary, findings };
  }

  async kbCheck(paths: string[]): Promise<Finding[]> {
    const tk = this.ump.toolkit();
    const r = await this.ump.run(["kb", "check", ...paths], { quiet: true, cwd: tk });
    const found = parseKbCheck(r.stdout + "\n" + r.stderr);
    for (const p of paths) this.kbDiags.delete(vscode.Uri.file(path.resolve(tk ?? "", p)));
    if (!paths.length) this.kbDiags.clear();
    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const f of found) {
      const file = path.resolve(tk ?? "", f.file ?? "");
      const d = new vscode.Diagnostic(new vscode.Range(0, 0, 0, 999), f.message, vscode.DiagnosticSeverity.Error);
      d.source = "ump kb";
      byFile.set(file, [...(byFile.get(file) ?? []), d]);
    }
    for (const [file, ds] of byFile) this.kbDiags.set(vscode.Uri.file(file), ds);
    return found;
  }

  /** Price check + budget guard before a paid fal call. Returns false to abort. */
  async confirmSpend(endpoint: string, units = 1): Promise<boolean> {
    if (!this.ump.hasFalKey) {
      const pick = await vscode.window.showWarningMessage("No fal key is set.", "Set fal Key");
      if (pick) await vscode.commands.executeCommand("universalModder.setFalKey");
      if (!this.ump.hasFalKey) return false;
    }
    if (!cfg<boolean>("fal.confirmBeforeGenerate", true)) return true;
    const r = await this.ump.run(["fal", "price", endpoint], { quiet: true });
    const m = /\$?\s*([0-9]+(?:\.[0-9]+)?)/.exec(r.stdout);
    const unit = m ? parseFloat(m[1]) : undefined;
    const est = unit !== undefined ? unit * units : undefined;
    const budget = cfg<number>("fal.budgetUsd", 0);
    let msg = `Generate with ${endpoint}? ${est !== undefined ? `About $${est.toFixed(3)}` : "Price unknown"}.`;
    if (budget > 0) {
      const after = this.st.falSpend + (est ?? 0);
      msg += ` Session spend: $${this.st.falSpend.toFixed(2)} of $${budget.toFixed(2)}.`;
      if (after > budget) msg = `Over budget. ${msg}`;
    }
    const ok = await vscode.window.showWarningMessage(msg, { modal: true, detail: r.stdout.trim().slice(0, 400) }, "Generate");
    if (ok && est !== undefined) this.st.addSpend(est);
    return !!ok;
  }

  refreshTree(name: keyof Trees): void { this.trees[name].refresh(); }
}
