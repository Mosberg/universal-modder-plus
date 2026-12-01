// Universal Modder Plus for VS Code: entry point.
import * as path from "path";
import * as vscode from "vscode";
import { registerAi } from "./ai";
import { registerCommands } from "./commands";
import { registerDebugger } from "./debug";
import { registerLanguages, registerTasks } from "./languages";
import { Services, Trees } from "./services";
import { State } from "./state";
import { BridgeConsole, Studio } from "./studio";
import { BackupsTree, GamesTree, KnowledgeTree, ProcessTree, ProjectTree, TemplatesTree, ToolkitTree } from "./trees";
import { cfg, Ump } from "./ump";

export interface UniversalModderApi {
  /** Run any ump command (argv without "ump"). */
  run(args: string[]): Promise<{ code: number; stdout: string; stderr: string }>;
  /** The toolkit clone in use, if any. */
  toolkit(): string | undefined;
  /** Send lines to the agent bridge. */
  bridge(lines: string[], port?: number): Promise<{ ok: boolean; raw: string; error?: string }[]>;
}

export async function activate(ctx: vscode.ExtensionContext): Promise<UniversalModderApi> {
  const ump = new Ump(ctx);
  await ump.loadFalKey();
  const st = new State(ctx, ump);
  const trees: Trees = {
    project: new ProjectTree(st), games: new GamesTree(st), processes: new ProcessTree(st), knowledge: new KnowledgeTree(st),
    templates: new TemplatesTree(st), toolkit: new ToolkitTree(st), backups: new BackupsTree(st),
  };
  const s = new Services(ctx, ump, st, trees);

  for (const [id, provider] of Object.entries(trees)) {
    const view = vscode.window.createTreeView(`universalModder.${id}`, { treeDataProvider: provider, showCollapseAll: ["knowledge", "toolkit", "games", "backups"].includes(id) });
    ctx.subscriptions.push(view);
    if (id === "games") st.changed.event((e) => { if (e === "games" || e === "scan") { provider.refresh(); view.badge = st.scans.size ? { value: st.scans.size, tooltip: `${st.scans.size} scanned` } : undefined; } });
    if (id === "project") st.changed.event((e) => { if (e === "project") provider.refresh(); });
  }

  registerCommands(s);
  new Studio(s);
  new BridgeConsole(s);
  registerLanguages(s);
  registerTasks(s);
  registerDebugger(s);
  registerAi(s);
  statusBar(s);
  terminals(s);
  uriHandler(s);

  ctx.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("universalModder.toolkitPath") || e.affectsConfiguration("universalModder.umpPath") || e.affectsConfiguration("universalModder.wslDistro")) {
        void vscode.commands.executeCommand("universalModder.refreshAll");
      }
      if (e.affectsConfiguration("universalModder")) terminalsEnv(s);
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => void vscode.commands.executeCommand("universalModder.refreshAll")),
  );

  void vscode.commands.executeCommand("setContext", "universalModder.hasToolkit", !!ump.toolkit());
  await st.loadCatalog(cfg<boolean>("catalog.autoRefresh", true) && vscode.workspace.isTrusted).catch(() => undefined);
  await st.detectProject();

  const open = cfg<string>("studio.openOnStartup", "modProject");
  if (open === "always" || (open === "modProject" && st.project)) void vscode.commands.executeCommand("universalModder.openStudio");

  if (!ump.toolkit() && !ctx.globalState.get("welcomed")) {
    void ctx.globalState.update("welcomed", true);
    void vscode.commands.executeCommand("workbench.action.openWalkthrough", "mosberg.universal-modder-plus#gettingStarted", false);
  }

  return {
    run: (args) => ump.run(args),
    toolkit: () => ump.toolkit(),
    bridge: (lines, port) => s.bridge(lines, port),
  };
}

function statusBar(s: Services): void {
  const proj = vscode.window.createStatusBarItem("universalModder.project", vscode.StatusBarAlignment.Left, 50);
  proj.name = "Universal Modder Plus: mod project";
  const guard = vscode.window.createStatusBarItem("universalModder.guard", vscode.StatusBarAlignment.Left, 49);
  guard.name = "Universal Modder Plus: guard";
  const spend = vscode.window.createStatusBarItem("universalModder.spend", vscode.StatusBarAlignment.Right, 100);
  spend.name = "Universal Modder Plus: fal spend";
  s.ctx.subscriptions.push(proj, guard, spend);
  const update = () => {
    if (!cfg<boolean>("statusBar.enabled", true)) { proj.hide(); guard.hide(); spend.hide(); return; }
    const p = s.st.project;
    proj.text = `$(game) ${p ? path.basename(p.root) : "Mod Studio"}`;
    proj.tooltip = new vscode.MarkdownString(p ? `**${p.root}**\n\ntemplate: ${p.marker?.template ?? "?"}\n\nClick to open Mod Studio` : "Open Mod Studio");
    proj.command = "universalModder.openStudio";
    proj.show();
    const on = cfg<boolean>("guard.enabled", true);
    guard.text = on ? "$(shield)" : "$(circle-slash) guard off";
    guard.tooltip = `Safety guard ${on ? "on" : "OFF"} for agents started in VS Code terminals · commits: ${cfg("guard.publishScope")}`;
    guard.backgroundColor = on ? undefined : new vscode.ThemeColor("statusBarItem.warningBackground");
    guard.command = "universalModder.toggleGuard";
    guard.show();
    const budget = cfg<number>("fal.budgetUsd", 0);
    if (s.st.falSpend > 0 || budget > 0) {
      spend.text = `$(credit-card) $${s.st.falSpend.toFixed(2)}${budget ? ` / $${budget}` : ""}`;
      spend.tooltip = "fal spend this workspace (estimates from prices). Click for the report.";
      spend.command = "universalModder.falSpend";
      spend.backgroundColor = budget && s.st.falSpend >= budget * 0.8 ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
      spend.show();
    } else spend.hide();
  };
  update();
  s.ctx.subscriptions.push(s.st.changed.event(update), vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration("universalModder") && update()));
}

/** PATH, UMP_GUARD, UMP_PUBLISH_GUARD (and optionally FAL_KEY) for every integrated terminal. */
function terminalsEnv(s: Services): void {
  const env = s.ctx.environmentVariableCollection;
  env.clear();
  env.description = "Universal Modder Plus: ump on PATH and safety-guard settings";
  const tk = s.ump.toolkit();
  if (tk && cfg<boolean>("terminal.addToPath", true)) env.prepend("PATH", path.join(tk, "bin") + path.delimiter);
  if (!cfg<boolean>("guard.enabled", true)) env.replace("UMP_GUARD", "off");
  env.replace("UMP_PUBLISH_GUARD", cfg<string>("guard.publishScope", "mod"));
  const agent = cfg<string>("agentName", "");
  if (agent) env.replace("UMP_AGENT", agent);
  env.replace("COMFYUI_URL", cfg<string>("comfy.url", "http://127.0.0.1:8188"));
  env.replace("LM_STUDIO_BASE_URL", cfg<string>("lmStudio.url", "http://127.0.0.1:1234"));
  env.replace("LM_STUDIO_TIMEOUT", String(cfg<number>("lmStudio.timeout", 300)));
  const lmModel = cfg<string>("lmStudio.model", "");
  const lmVlm = cfg<string>("lmStudio.vlmModel", "");
  const lmLedger = cfg<string>("lmStudio.ledger", "");
  if (lmModel) env.replace("LM_STUDIO_MODEL", lmModel); else env.delete("LM_STUDIO_MODEL");
  if (lmVlm) env.replace("LM_STUDIO_VLM_MODEL", lmVlm); else env.delete("LM_STUDIO_VLM_MODEL");
  if (lmLedger) env.replace("UMP_OFFLOAD_LEDGER", lmLedger); else env.delete("UMP_OFFLOAD_LEDGER");
  env.persistent = !cfg<boolean>("terminal.injectFalKey", false);
  if (cfg<boolean>("terminal.injectFalKey", false) && s.ump.falKeyValue) env.replace("FAL_KEY", s.ump.falKeyValue);
}

function terminals(s: Services): void {
  terminalsEnv(s);
  s.ctx.subscriptions.push(s.ctx.secrets.onDidChange(() => terminalsEnv(s)));
  s.ctx.subscriptions.push(vscode.window.registerTerminalProfileProvider("universalModder.terminal", {
    provideTerminalProfile: () => new vscode.TerminalProfile({ name: "ump", env: s.ump.env(), cwd: s.modRoot(), iconPath: new vscode.ThemeIcon("game"),
      message: "Universal Modder Plus terminal: ump is on PATH, guard settings applied." }),
  }));
}

/** vscode://mosberg.universal-modder-plus/<action>?… — e.g. /scan?game=Terraria, /kb?q=bepinex, /studio?tab=bridge, /run?args=scan,--list */
function uriHandler(s: Services): void {
  s.ctx.subscriptions.push(vscode.window.registerUriHandler({
    async handleUri(uri): Promise<void> {
      const q = new URLSearchParams(uri.query);
      const action = uri.path.replace(/^\//, "");
      switch (action) {
        case "scan": await vscode.commands.executeCommand("universalModder.scanGame", q.get("game") ?? undefined); return;
        case "kb": await vscode.commands.executeCommand("universalModder.kbSearch", q.get("q") ?? undefined); return;
        case "note": await vscode.commands.executeCommand("universalModder.kbOpenNote", q.get("path") ?? undefined); return;
        case "studio": await vscode.commands.executeCommand("universalModder.openStudio", q.get("tab") ?? undefined); return;
        case "new": await vscode.commands.executeCommand("universalModder.newMod", { template: q.get("template") ?? undefined, game: q.get("game") ?? undefined }); return;
        case "run": {
          const args = (q.get("args") ?? "").split(",").filter(Boolean);
          if (!args.length) return;
          // links come from outside VS Code: always show the form instead of running directly
          await vscode.commands.executeCommand("universalModder.internal.studio", "commands", args.filter((a) => !a.startsWith("-")).slice(0, 3));
          return;
        }
        default: void vscode.window.showWarningMessage(`Unknown Universal Modder Plus link: ${action}`);
      }
    },
  }));
}

export function deactivate(): void { /* disposables clean up */ }
