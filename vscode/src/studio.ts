// Mod Studio (WebviewPanel) and the Bridge Console (WebviewView in the panel area).
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { buildArgs, find, FormValue, isMutating, prefersTerminal } from "./pure/catalog";
import { parseShotPaths } from "./pure/parse";
import { Services } from "./services";
import { cfg } from "./ump";

type Msg = { type: string; id?: number; [k: string]: unknown };

function html(webview: vscode.Webview, ext: vscode.Uri, entry: "studio" | "console", title: string): string {
  const nonce = crypto.randomBytes(16).toString("base64");
  const js = webview.asWebviewUri(vscode.Uri.joinPath(ext, "media", `${entry}.js`));
  const css = webview.asWebviewUri(vscode.Uri.joinPath(ext, "media", "studio.css"));
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data: https:`,
    `media-src ${webview.cspSource} https:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `font-src ${webview.cspSource}`,
  ].join("; ");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${css}"><title>${title}</title></head>
<body class="${entry}"><div id="app" aria-live="polite">Loading…</div><script nonce="${nonce}" src="${js}"></script></body></html>`;
}

/** Message handling shared by the studio and the console. */
async function handle(s: Services, webview: vscode.Webview, m: Msg): Promise<void> {
  const { ump, st } = s;
  const reply = (body: Record<string, unknown>) => void webview.postMessage({ type: "reply", id: m.id, ...body });
  try {
    switch (m.type) {
      case "ready":
      case "state":
        await postState(s, webview);
        break;
      case "runForm": {
        const p = m.path as string[];
        const node = st.catalog ? find(st.catalog, p) : undefined;
        if (!node) { reply({ error: `unknown command ${p.join(" ")}` }); break; }
        const args = buildArgs(p, node, m.values as Record<string, FormValue>);
        if (isMutating(p) && cfg<boolean>("tools.confirmRun", true) && !m.confirmed) {
          const ok = await vscode.window.showWarningMessage(`Run ${ump.describe(args)}?`, { modal: true, detail: "This command changes files, spends credits or sends input." }, "Run");
          if (!ok) { reply({ cancelled: true, args }); break; }
        }
        if (m.terminal || (prefersTerminal(p) && cfg<boolean>("output.runLongCommandsInTerminal", true))) {
          ump.runInTerminal(args, { cwd: s.modRoot() });
          reply({ terminal: true, args });
          break;
        }
        const r = await ump.run(args, { cwd: s.modRoot() });
        reply({ code: r.code, stdout: r.stdout, stderr: r.stderr, args });
        break;
      }
      case "preview": {
        const p = m.path as string[];
        const node = st.catalog ? find(st.catalog, p) : undefined;
        try { reply({ line: node ? ump.describe(buildArgs(p, node, m.values as Record<string, FormValue>)) : "" }); }
        catch (e) { reply({ line: "", error: (e as Error).message }); }
        break;
      }
      case "command":
        reply({ result: await vscode.commands.executeCommand(`universalModder.${m.command as string}`, ...((m.args as unknown[]) ?? [])) ?? null });
        break;
      case "scan": {
        const r = await st.scan(m.game as string);
        reply({ scan: r ?? null });
        break;
      }
      case "refreshGames":
        await st.refreshGames();
        reply({ games: st.games });
        break;
      case "kbSearch": {
        const rows = await ump.runJson(["kb", "search", m.query as string, "--json", "--limit", String(cfg<number>("kb.searchLimit", 25)),
          ...((m.engine as string) ? ["--engine", m.engine as string] : []), ...((m.route as string) ? ["--route", m.route as string] : [])]);
        reply({ rows: rows ?? [] });
        break;
      }
      case "kbShow": {
        const kd = s.trees.knowledge.knowledgeDir();
        const file = kd ? path.join(kd, m.path as string) : "";
        const text = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : (await ump.run(["kb", "show", m.path as string], { quiet: true })).stdout;
        reply({ text });
        break;
      }
      case "bridge": {
        const replies = await s.bridge(m.lines as string[], m.port as number | undefined);
        reply({ replies });
        break;
      }
      case "shot": {
        const proc = (m.process as string) || cfg<string>("window.process", "");
        if (!proc) { reply({ error: "Set a process first." }); break; }
        const dir = s.inMod(cfg<string>("window.screenshotFolder", "shots"));
        fs.mkdirSync(dir, { recursive: true });
        const out = path.join(dir, `${proc.replace(/[^\w.-]+/g, "_")}-${Date.now()}.png`);
        const r = await ump.run(["win", "shot", out, "--exe", proc, "--scale", String(cfg<number>("window.screenshotScale", 0.33))], { quiet: true });
        const files = parseShotPaths(r.stdout);
        const show = files.find((f) => /scaled|small|_s\.|\.\d+x/i.test(f)) ?? files[0] ?? out;
        if (r.code !== 0 || !fs.existsSync(show)) { reply({ error: (r.stderr || r.stdout).trim() || "screenshot failed" }); break; }
        reply({ path: show, src: "data:image/png;base64," + fs.readFileSync(show).toString("base64") });
        break;
      }
      case "drive": {
        const r = await ump.run(["win", "drive", "--proc", m.process as string, ...(m.steps as string[])], {});
        reply({ code: r.code, stdout: r.stdout, stderr: r.stderr });
        break;
      }
      case "setting":
        await vscode.workspace.getConfiguration("universalModder").update(m.key as string, m.value, vscode.ConfigurationTarget.Global);
        reply({ ok: true });
        break;
      case "open":
        await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(m.path as string), vscode.ViewColumn.Beside);
        break;
      case "reveal":
        await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(m.path as string));
        break;
      case "pickFile": {
        const r = await vscode.window.showOpenDialog({ canSelectFiles: !m.folder, canSelectFolders: !!m.folder, defaultUri: s.modRoot() ? vscode.Uri.file(s.modRoot()!) : undefined });
        reply({ path: r?.[0]?.fsPath ?? null });
        break;
      }
      case "readJson": {
        const f = m.path as string;
        reply({ json: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null });
        break;
      }
      case "writeJson":
        fs.writeFileSync(m.path as string, JSON.stringify(m.json, null, 2) + "\n", "utf8");
        reply({ ok: true });
        break;
      case "copy":
        await vscode.env.clipboard.writeText(m.text as string);
        break;
      default:
        reply({ error: `unknown message ${m.type}` });
    }
  } catch (e) {
    reply({ error: (e as Error).message });
  }
}

async function postState(s: Services, webview: vscode.Webview): Promise<void> {
  const { st, ump } = s;
  if (!st.catalog) await st.loadCatalog(false);
  if (!s.trees.templates.rows.length) await s.trees.templates.getChildren();
  if (!s.trees.backups.rows.length) await s.trees.backups.getChildren().catch(() => []);
  const c = vscode.workspace.getConfiguration("universalModder");
  const settings: Record<string, unknown> = {};
  for (const k of ["toolkitPath", "defaultGame", "agentName", "window.process", "bridge.port", "bridge.host", "comfy.url", "fal.quality", "fal.budgetUsd",
    "fal.confirmBeforeGenerate", "fal.outputFolder", "guard.enabled", "guard.publishScope", "agent.cli", "window.screenshotScale", "window.checkIdleBeforeDriving", "tools.confirmRun"]) settings[k] = c.get(k);
  const root = s.modRoot();
  const edl = root && fs.existsSync(path.join(root, "showcase.edl.json")) ? path.join(root, "showcase.edl.json") : undefined;
  void webview.postMessage({
    type: "state",
    catalog: st.catalog, games: st.games, scans: Object.fromEntries(st.scans), project: st.project, modlog: st.modlogTail(80),
    toolkit: ump.toolkit() ?? null, trusted: vscode.workspace.isTrusted, hasFalKey: ump.hasFalKey, spend: st.falSpend, settings,
    templates: s.trees.templates.rows, backups: s.trees.backups.rows, edl: edl ?? null, platform: process.platform,
  });
}

export class Studio {
  static readonly viewType = "universalModder.studio";
  private panel: vscode.WebviewPanel | undefined;

  constructor(private readonly s: Services) {
    const { ctx, st } = s;
    ctx.subscriptions.push(
      vscode.commands.registerCommand("universalModder.internal.studio", (tab?: string, arg?: unknown) => this.open(tab, arg)),
      vscode.window.registerWebviewPanelSerializer(Studio.viewType, {
        deserializeWebviewPanel: async (panel) => { this.attach(panel); },
      }),
      st.changed.event(() => { if (this.panel) void postState(s, this.panel.webview); }),
      s.bridgeLog.event((e) => void this.panel?.webview.postMessage({ type: "bridgeLog", ...e })),
      s.ump.onDidRun.event((r) => void this.panel?.webview.postMessage({ type: "ran", args: r.args, code: r.code })),
      vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("universalModder") && this.panel) void postState(s, this.panel.webview); }),
    );
  }

  open(tab?: string, arg?: unknown): void {
    if (!this.panel) {
      const panel = vscode.window.createWebviewPanel(Studio.viewType, "Mod Studio", vscode.ViewColumn.Active, {
        enableScripts: true, retainContextWhenHidden: true, enableCommandUris: true, enableFindWidget: true,
        localResourceRoots: [vscode.Uri.joinPath(this.s.ctx.extensionUri, "media"), ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri)],
      });
      this.attach(panel);
    } else {
      this.panel.reveal();
    }
    if (tab) void this.panel!.webview.postMessage({ type: "goto", tab, arg });
  }

  private attach(panel: vscode.WebviewPanel): void {
    this.panel = panel;
    panel.iconPath = vscode.Uri.joinPath(this.s.ctx.extensionUri, "media", "activity.svg");
    panel.webview.options = { enableScripts: true, enableCommandUris: true, localResourceRoots: [vscode.Uri.joinPath(this.s.ctx.extensionUri, "media")] };
    panel.webview.html = html(panel.webview, this.s.ctx.extensionUri, "studio", "Mod Studio");
    panel.webview.onDidReceiveMessage((m: Msg) => handle(this.s, panel.webview, m));
    panel.onDidDispose(() => { this.panel = undefined; });
  }
}

export class BridgeConsole implements vscode.WebviewViewProvider {
  static readonly viewId = "universalModder.bridgeConsole";
  private view: vscode.WebviewView | undefined;
  constructor(private readonly s: Services) {
    s.ctx.subscriptions.push(
      vscode.window.registerWebviewViewProvider(BridgeConsole.viewId, this, { webviewOptions: { retainContextWhenHidden: true } }),
      s.bridgeLog.event((e) => void this.view?.webview.postMessage({ type: "bridgeLog", ...e })),
    );
  }
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.s.ctx.extensionUri, "media")] };
    view.webview.html = html(view.webview, this.s.ctx.extensionUri, "console", "Bridge Console");
    view.webview.onDidReceiveMessage((m: Msg) => handle(this.s, view.webview, m));
    view.onDidDispose(() => { this.view = undefined; });
  }
}
