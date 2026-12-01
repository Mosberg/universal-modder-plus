// Every universalModder.* command.
import * as cp from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { find, leaves } from "./pure/catalog";
import { parseBridgeScript } from "./pure/bridge";
import { parseShotPaths, BackupRow, ProcRow, TemplateRow } from "./pure/parse";
import { parseWindrive } from "./pure/windrive";
import { Services } from "./services";
import { Game } from "./state";
import { Item } from "./trees";
import { cfg, FAL_SECRET } from "./ump";

const isWin = process.platform === "win32";
const TOOLKIT_REPO = "https://github.com/Mosberg/universal-modder-plus";

type Handler = (...args: unknown[]) => unknown;

function data<T>(x: unknown): T | undefined {
  if (x instanceof Item) return x.data as T;
  // plain objects come from the studio webview and the chat participant
  return x && typeof x === "object" && !(x instanceof vscode.Uri) && !Array.isArray(x) ? (x as T) : undefined;
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function openText(content: string, language = "markdown"): Promise<void> {
  const doc = await vscode.workspace.openTextDocument({ content, language });
  await vscode.window.showTextDocument(doc, { preview: false });
}

async function openFile(file: string, beside = false): Promise<void> {
  await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false, viewColumn: beside ? vscode.ViewColumn.Beside : undefined });
}

/** Run python with the toolkit on sys.path (for the guard test). */
function runPython(tk: string, args: string[], input: string): Promise<{ code: number; out: string; err: string }> {
  const setPy = cfg<string>("pythonPath", "");
  const tries = setPy ? [[setPy]] : isWin ? [["py", "-3"], ["python"]] : [["python3"], ["python"]];
  return new Promise((resolve) => {
    const attempt = (i: number) => {
      if (i >= tries.length) return resolve({ code: 127, out: "", err: "python not found (set universalModder.pythonPath)" });
      const [exe, ...pre] = tries[i];
      const child = cp.spawn(exe, [...pre, ...args], { cwd: tk, env: { ...process.env, PYTHONUTF8: "1" }, windowsHide: true });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("error", () => attempt(i + 1));
      child.on("close", (code) => resolve({ code: code ?? 1, out, err }));
      child.stdin.end(input);
    };
    attempt(0);
  });
}

export function registerCommands(s: Services): void {
  const { ump, st, ctx } = s;
  const reg = (id: string, fn: Handler) => ctx.subscriptions.push(vscode.commands.registerCommand(`universalModder.${id}`, fn));
  const longInTerminal = () => cfg<boolean>("output.runLongCommandsInTerminal", true);

  const gameOf = async (x: unknown): Promise<string | undefined> => data<Game>(x)?.name ?? (typeof x === "string" ? x : await s.pickGame());
  const scanOf = async (x: unknown) => {
    const name = await gameOf(x);
    if (!name) return undefined;
    return st.scans.get(name) ?? (await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Scanning ${name}…` }, () => st.scan(name)));
  };

  // ── Studio & core ─────────────────────────────────────────────
  reg("openStudio", (tab?: unknown) => vscode.commands.executeCommand("universalModder.internal.studio", typeof tab === "string" ? tab : undefined));

  reg("runCommand", async (preset?: unknown) => {
    const cat = st.catalog ?? (await st.loadCatalog(false));
    let pathArr: string[] | undefined = Array.isArray(preset) ? (preset as string[]) : undefined;
    if (!pathArr) {
      const pick = await vscode.window.showQuickPick(leaves(cat).map((l) => ({ label: `ump ${l.path.join(" ")}`, detail: l.node.description || l.node.help, p: l.path })),
        { placeHolder: "ump command (opens its form in Mod Studio)", matchOnDetail: true });
      pathArr = pick?.p;
    }
    if (pathArr) await vscode.commands.executeCommand("universalModder.internal.studio", "commands", pathArr);
  });

  reg("runCommandInTerminal", async () => {
    const line = await vscode.window.showInputBox({ prompt: "ump arguments (without 'ump')", placeHolder: "scan Terraria" });
    if (line) ump.runInTerminal(line.match(/"[^"]*"|\S+/g)?.map((a) => a.replace(/^"|"$/g, "")) ?? []);
  });
  reg("rerunLast", () => ump.rerunLast() ?? vscode.window.showInformationMessage("No ump command has run yet."));
  reg("refreshAll", async () => {
    await st.loadCatalog(cfg<boolean>("catalog.autoRefresh", true));
    await st.detectProject();
    for (const t of Object.values(s.trees)) t.refresh();
  });
  reg("refreshCatalog", async () => {
    const c = await st.loadCatalog(true);
    void vscode.window.showInformationMessage(`ump ${c.version}: ${leaves(c).length} commands in ${Object.keys(c.groups).length} groups.`);
  });
  reg("showOutput", () => ump.output.show());
  reg("openTerminal", () => ump.terminal().show());

  // ── Setup ────────────────────────────────────────────────────
  reg("setToolkitPath", async () => {
    const dir = await s.pickFolder("Select your universal-modder-plus clone (contains ump/cli.py)");
    if (!dir) return;
    if (!fs.existsSync(path.join(dir, "ump", "cli.py"))) { void vscode.window.showErrorMessage("That folder has no ump/cli.py — it isn't a universal-modder-plus clone."); return; }
    await vscode.workspace.getConfiguration("universalModder").update("toolkitPath", dir, vscode.ConfigurationTarget.Global);
    await vscode.commands.executeCommand("universalModder.refreshAll");
  });
  reg("cloneToolkit", async () => {
    const parent = await s.pickFolder("Clone universal-modder-plus into…");
    if (!parent) return;
    const dest = path.join(parent, "universal-modder-plus");
    ump.runInTerminal(["git", "clone", TOOLKIT_REPO, dest], { raw: true });
    await vscode.workspace.getConfiguration("universalModder").update("toolkitPath", dest, vscode.ConfigurationTarget.Global);
    const open = await vscode.window.showInformationMessage("Cloning in the terminal. Toolkit path set.", "Open Folder", "Add to Workspace");
    if (open === "Open Folder") await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dest), { forceNewWindow: true });
    if (open === "Add to Workspace") vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders?.length ?? 0, 0, { uri: vscode.Uri.file(dest) });
  });
  reg("installUmp", async () => {
    const tk = ump.toolkit();
    if (!tk) { void vscode.window.showWarningMessage("Set or clone the toolkit first.", "Clone", "Set Path").then((p) => p && vscode.commands.executeCommand(p === "Clone" ? "universalModder.cloneToolkit" : "universalModder.setToolkitPath")); return; }
    // git pull, then let bin/ump bootstrap its venv (uv) by running a cheap command
    ump.runInTerminal(["git", "-C", tk, "pull", "--ff-only"], { raw: true });
    ump.runInTerminal(["--help"]);
  });
  reg("installClaudePlugin", () => {
    ump.runInTerminal(["claude", "plugin", "marketplace", "add", "Mosberg/universal-modder-plus"], { raw: true });
    ump.runInTerminal(["claude", "plugin", "install", "universal-modder-plus@universal-modder-plus"], { raw: true });
  });
  reg("checkSetup", async () => {
    const tk = ump.toolkit();
    const lines: string[] = [`# Universal Modder Plus setup — ${new Date().toLocaleString()}`, ""];
    const ok = (b: boolean) => (b ? "✅" : "❌");
    lines.push(`${ok(!!tk && fs.existsSync(path.join(tk, "ump", "cli.py")))} toolkit: \`${tk ?? "not set"}\``);
    lines.push(`- ump command: \`${ump.command().join(" ")}\``);
    const ver = await ump.run(["--help"], { quiet: true });
    lines.push(`${ok(ver.code === 0)} ump runs${ver.code === 0 ? "" : `: ${ver.stderr.trim().split(/\r?\n/).pop()}`}`);
    lines.push(`${ok(ump.hasFalKey)} fal key ${ump.hasFalKey ? "stored" : "not set (only needed for paid generation)"}`);
    const comfy = await ump.run(["comfy", "status"], { quiet: true });
    lines.push(`${comfy.code === 0 ? "✅" : "➖"} ComfyUI at ${cfg("comfy.url")}: ${comfy.code === 0 ? "up" : "not reachable (optional)"}`);
    lines.push(`${ok(vscode.workspace.isTrusted)} workspace trusted`);
    lines.push(`- guard in terminals: ${cfg<boolean>("guard.enabled", true) ? "on" : "off"}, commit scope: ${cfg("guard.publishScope")}`);
    lines.push(`- mod project: ${st.project?.root ?? "none detected"}`);
    if (st.catalog) lines.push(`- catalog: ump ${st.catalog.version}, ${leaves(st.catalog).length} commands`);
    if (isWin) {
      const ps = await ump.run(["win", "ps"], { quiet: true });
      lines.push(`${ps.code === 0 ? "✅" : "➖"} window tools ${ps.code === 0 ? "work" : "missing — run 'Install Windows Capture/Input Tools'"}`);
    }
    await openText(lines.join("\n"));
  });
  reg("openToolkitFolder", async () => {
    const tk = ump.toolkit();
    if (tk) await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(tk), { forceNewWindow: true });
    else await vscode.commands.executeCommand("universalModder.setToolkitPath");
  });
  reg("openReadme", async () => {
    const tk = ump.toolkit();
    if (tk && fs.existsSync(path.join(tk, "README.md"))) await vscode.commands.executeCommand("markdown.showPreview", vscode.Uri.file(path.join(tk, "README.md")));
    else await vscode.env.openExternal(vscode.Uri.parse(TOOLKIT_REPO));
  });

  // ── Games ────────────────────────────────────────────────────
  reg("refreshGames", async () => { await st.refreshGames(); s.trees.games.refresh(); });
  reg("scanGame", async (x?: unknown) => {
    const name = await gameOf(x);
    if (!name) return;
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Scanning ${name}…` }, () => st.scan(name));
    s.trees.games.refresh();
    if (!r) { void vscode.window.showErrorMessage(`Scan failed for ${name}. See Output.`, "Show Output").then((p) => p && ump.output.show()); return; }
    void vscode.commands.executeCommand("universalModder.internal.studio", "games", r.name);
  });
  reg("openGameFolder", async (x?: unknown) => {
    const g = data<Game>(x) ?? st.games.find((y) => y.name === (x as string));
    const p = g?.path ?? (await scanOf(x))?.path;
    if (p) await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(p), { forceNewWindow: true });
  });
  reg("revealGameInOs", async (x?: unknown) => {
    const p = data<Game>(x)?.path ?? (await scanOf(x))?.path;
    if (p) await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(p));
  });
  reg("copyGamePath", async (x?: unknown) => {
    const p = data<Game>(x)?.path ?? (await scanOf(x))?.path;
    if (p) { await vscode.env.clipboard.writeText(p); void vscode.window.setStatusBarMessage(`Copied ${p}`, 3000); }
  });
  reg("openPlaybook", async (x?: unknown) => {
    const scan = await scanOf(x);
    const tk = ump.toolkit();
    if (!scan || !tk) return;
    const pb = scan.playbook ? (path.isAbsolute(scan.playbook) ? scan.playbook : path.join(tk, scan.playbook)) : "";
    const alt = path.join(tk, "skills", "mod-any-game", "references", "engines", `${scan.engine?.key}.md`);
    const file = [pb, alt].find((f) => f && fs.existsSync(f));
    if (file) await vscode.commands.executeCommand("markdown.showPreview", vscode.Uri.file(file));
    else void vscode.window.showInformationMessage(`No playbook for engine ${scan.engine?.label ?? "?"}.`);
  });
  reg("newModForGame", async (x?: unknown) => {
    const scan = await scanOf(x);
    if (scan) await vscode.commands.executeCommand("universalModder.newMod", { game: scan.name, gameDir: scan.path, engine: scan.engine?.key });
  });
  reg("launchGame", async (x?: unknown) => {
    const g = data<Game>(x);
    const target = g?.store === "steam" && g.appid ? g.appid : g?.path ?? (await s.pickFile("Game executable", { Executables: ["exe", "sh", ""] }));
    if (!target) return;
    const steam = g?.store === "steam" && !!g.appid;
    const env = cfg<boolean>("bridge.setPortOnLaunch", true) ? { AGENT_BRIDGE_PORT: String(cfg<number>("bridge.port", 7878)) } : undefined;
    const exe = steam ? target : target.toLowerCase().endsWith(".exe") ? target : (Object.keys((await scanOf(g?.name))?.executables ?? {}).map((e) => path.join(g?.path ?? "", e))[0] ?? target);
    await ump.runWithProgress(`Launching ${g?.name ?? path.basename(exe)}`, ["win", "launch", ...(steam ? ["--steam", target] : [exe])], { env });
    setTimeout(() => s.trees.processes.refresh(), 4000);
  });
  reg("debugGame", async (x?: unknown) => {
    const g = data<Game>(x);
    const scan = g ? await scanOf(g.name) : undefined;
    const exeRel = scan ? Object.keys(scan.executables ?? {})[0] : undefined;
    const config: vscode.DebugConfiguration = {
      type: "ump-game", request: "launch", name: `Launch ${g?.name ?? "game"} (ump)`,
      ...(g?.store === "steam" && g.appid ? { steamAppId: g.appid } : { exe: exeRel && g ? path.join(g.path, exeRel) : "" }),
      process: exeRel ? path.basename(exeRel).replace(/\.exe$/i, "") : cfg<string>("window.process", ""),
      logFile: "", bridgePort: cfg<number>("bridge.port", 7878), killOnStop: true,
    };
    if (!config.steamAppId && !config.exe) {
      const exe = await s.pickFile("Game executable", { Executables: ["exe"] });
      if (!exe) return;
      config.exe = exe; config.process = path.basename(exe).replace(/\.exe$/i, "");
    }
    await vscode.debug.startDebugging(vscode.workspace.workspaceFolders?.[0], config);
  });
  reg("screenshotGame", async (x?: unknown) => {
    const proc = data<ProcRow>(x)?.name ?? (await s.pickProcess());
    if (!proc) return;
    const dir = s.inMod(cfg<string>("window.screenshotFolder", "shots"));
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `${proc.replace(/[^\w.-]+/g, "_")}-${Date.now()}.png`);
    const r = await ump.runWithProgress(`Screenshot ${proc}`, ["win", "shot", out, "--exe", proc, "--scale", String(cfg<number>("window.screenshotScale", 0.33))]);
    if (r.code === 0) {
      const files = parseShotPaths(r.stdout);
      await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(files[0] ?? out), vscode.ViewColumn.Beside);
    }
  });
  reg("recordGame", async (x?: unknown) => {
    const proc = data<ProcRow>(x)?.name ?? (await s.pickProcess());
    if (!proc) return;
    const secs = await vscode.window.showInputBox({ prompt: "Seconds to record", value: String(cfg<number>("window.recordSeconds", 30)) });
    if (!secs) return;
    const out = s.inMod(path.join("clips", `${proc.replace(/[^\w.-]+/g, "_")}-${Date.now()}.mp4`));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    ump.runInTerminal(["win", "record", "--out", out, "--seconds", secs, "--fps", String(cfg<number>("window.recordFps", 60)), "--exe", proc]);
  });
  reg("listProcesses", async () => {
    const r = await ump.run(["win", "ps"], { quiet: true });
    const pick = await vscode.window.showQuickPick(r.stdout.split(/\r?\n/).filter((l) => /^\s*\d+/.test(l)).map((l) => ({ label: l.trim() })), { placeHolder: "Windows with a title (pid, process, title)" });
    if (pick) await vscode.env.clipboard.writeText(pick.label.split(/\s+/)[0]);
    await vscode.commands.executeCommand("universalModder.processes.focus");
  });
  reg("refreshProcesses", () => s.trees.processes.refresh());
  reg("killProcess", async (x?: unknown) => {
    const p = data<ProcRow>(x);
    const pid = p ? String(p.pid) : await vscode.window.showInputBox({ prompt: "PID to kill (exact PID only — never by name)", validateInput: (v) => (/^\d+$/.test(v) ? null : "A number") });
    if (!pid) return;
    const ok = await vscode.window.showWarningMessage(`Kill PID ${pid}${p ? ` (${p.name})` : ""}?`, { modal: true }, "Kill");
    if (!ok) return;
    await ump.runWithProgress(`Kill ${pid}`, ["win", "kill", pid]);
    s.trees.processes.refresh();
  });
  reg("checkIdle", async () => {
    const proc = cfg<string>("window.process", "") || ".";
    const r = await ump.run(["win", "drive", "--proc", proc, "idle"], { quiet: true });
    const m = /([0-9.]+)/.exec(r.stdout);
    void vscode.window.showInformationMessage(m ? `You've been idle ${m[1]} s.${parseFloat(m[1]) < 60 ? " Driving input now would fight you." : ""}` : `Idle check failed: ${(r.stderr || r.stdout).trim()}`);
  });
  reg("winSetup", () => ump.runInTerminal(["win", "setup"]));

  // ── Mods ─────────────────────────────────────────────────────
  reg("newMod", async (opts?: unknown) => {
    const folderArg = opts instanceof vscode.Uri ? opts.fsPath : undefined;
    const pre = (opts && typeof opts === "object" && !(opts instanceof Item) && !(opts instanceof vscode.Uri) ? opts : {}) as { game?: string; gameDir?: string; template?: string; engine?: string };
    const tplFromTree = opts instanceof Item ? (opts.data as TemplateRow).name : undefined;
    if (!s.trees.templates.rows.length) await s.trees.templates.getChildren();
    const rows = s.trees.templates.rows;
    const suggest = (pre.engine ?? "").toLowerCase();
    const sorted = [...rows].sort((a, b) => Number(b.name.includes(suggest.split("-")[0] || "~")) - Number(a.name.includes(suggest.split("-")[0] || "~")));
    const template = tplFromTree ?? pre.template ?? (await vscode.window.showQuickPick(sorted.map((t) => ({ label: t.name, description: t.loader, detail: t.description })), { placeHolder: "Loader template" }))?.label;
    if (!template) return;
    const name = await vscode.window.showInputBox({ prompt: "Mod name (PascalCase)", placeHolder: "BetterTooltips", validateInput: (v) => (/^[A-Za-z][A-Za-z0-9]*$/.test(v) ? null : "Letters and digits, starting with a letter") });
    if (!name) return;
    const parent = folderArg || cfg<string>("modsFolder", "") || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || (await s.pickFolder("Parent folder for the new mod"));
    if (!parent) return;
    const args = ["mod", "new", template, name, "--dir", path.join(parent, name)];
    if (pre.gameDir || pre.game) args.push("--game", pre.gameDir ?? pre.game ?? "");
    const author = cfg<string>("defaultAuthor", "");
    if (author) args.push("--author", author);
    const r = await ump.runWithProgress(`Creating ${name} from ${template}`, args, { cwd: parent });
    if (r.code !== 0) return;
    const dest = path.join(parent, name);
    const inWs = (vscode.workspace.workspaceFolders ?? []).some((f) => dest.startsWith(f.uri.fsPath));
    const pick = await vscode.window.showInformationMessage(`Created ${name}.`, ...(inWs ? ["Open MODLOG"] : ["Open Folder", "Add to Workspace"]));
    if (pick === "Open Folder") await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dest), { forceNewWindow: true });
    if (pick === "Add to Workspace") vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders?.length ?? 0, 0, { uri: vscode.Uri.file(dest) });
    if (pick === "Open MODLOG" && fs.existsSync(path.join(dest, "MODLOG.md"))) await openFile(path.join(dest, "MODLOG.md"));
    await st.detectProject();
    s.trees.project.refresh();
  });
  reg("openModlog", async () => {
    await st.detectProject();
    if (st.project?.modlog) await openFile(st.project.modlog);
    else void vscode.window.showInformationMessage("No MODLOG.md found. Create a mod, or mark this folder as a mod project.", "Mark Folder").then((p) => p && vscode.commands.executeCommand("universalModder.markWorkspaceAsMod"));
  });
  reg("addModlogEntry", async (text?: unknown) => {
    await st.detectProject();
    const root = st.project?.root ?? s.modRoot();
    if (!root) return;
    const entry = typeof text === "string" ? text : await vscode.window.showInputBox({ prompt: "MODLOG entry (what you did, what worked, what broke)", placeHolder: "Hooked Player.Update; F8 toggles overlay — works in-game" });
    if (!entry) return;
    const file = path.join(root, "MODLOG.md");
    const line = `- ${stamp()} ${entry}${cfg<string>("agentName", "") ? ` (${cfg("agentName")})` : ""}\n`;
    const prev = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : `# MODLOG\n\n`;
    fs.writeFileSync(file, prev.endsWith("\n") ? prev + line : prev + "\n" + line, "utf8");
    await st.detectProject();
    s.trees.project.refresh();
  });
  reg("publishCheck", async (folder?: unknown) => {
    const dir = (folder instanceof vscode.Uri ? folder.fsPath : typeof folder === "string" ? folder : undefined) ?? s.modRoot();
    if (!dir) return;
    const scan = [...st.scans.values()].pop();
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Publish check ${path.basename(dir)}…` }, () => s.publishCheck(dir, scan?.path));
    const msg = r.summary || (r.code === 0 ? "Publish check passed." : "Publish check failed.");
    const fn = r.findings.some((f) => f.severity === "error") ? vscode.window.showErrorMessage : r.findings.length ? vscode.window.showWarningMessage : vscode.window.showInformationMessage;
    const pick = await fn(msg, ...(r.findings.length ? ["Show Problems"] : []));
    if (pick) await vscode.commands.executeCommand("workbench.actions.view.problems");
  });
  reg("publishCheckFolder", (uri?: unknown) => vscode.commands.executeCommand("universalModder.publishCheck", uri));
  reg("createVerifyBrief", async () => {
    const root = s.modRoot();
    if (!root) return;
    const claim = await vscode.window.showInputBox({ prompt: "What should the verifier prove? (the claim, in one line)", placeHolder: "F8 opens the overlay and shows live FPS" });
    if (!claim) return;
    const scan = [...st.scans.values()].pop();
    const file = path.join(root, "VERIFY.md");
    const body = [
      "# Verification brief", "", `Claim: ${claim}`, "",
      `Game: ${scan?.name ?? "?"}${scan ? ` (${scan.engine?.label})` : ""}`, `Process: ${cfg<string>("window.process", "") || "?"}`,
      `Bridge: 127.0.0.1:${cfg<number>("bridge.port", 7878)}`, "",
      "## How to check", "1. Launch the game with the mod (Run and Debug → Launch game (ump)).", "2. Drive it to the state in the claim (bridge or WinDrive script).",
      "3. Screenshot before and after (`ump win shot`).", "4. Record PASS / FAIL with evidence paths below.", "", "## Evidence", "",
    ].join("\n");
    if (!fs.existsSync(file) || (await vscode.window.showWarningMessage("VERIFY.md exists. Replace it?", "Replace")) === "Replace") fs.writeFileSync(file, body, "utf8");
    await openFile(file);
  });
  reg("runVerifier", () => {
    const prefix = cfg<string>("agent.pluginPrefix", "universal-modder-plus:");
    const prompt = `Use the ${prefix}mod-verifier agent to verify the claim in VERIFY.md against the running game. Report PASS or FAIL with evidence.`;
    ump.runInTerminal([cfg<string>("agent.cli", "claude"), ...cfg<string[]>("agent.extraArgs", []), prompt], { raw: true, cwd: s.modRoot() });
  });
  reg("markWorkspaceAsMod", async (uri?: unknown) => {
    const dir = uri instanceof vscode.Uri ? uri.fsPath : s.modRoot() ?? (await s.pickFolder("Mod folder"));
    if (!dir) return;
    const marker = path.join(dir, ".ump-mod");
    if (!fs.existsSync(marker)) fs.writeFileSync(marker, JSON.stringify({ name: path.basename(dir), created: stamp() }, null, 2) + "\n", "utf8");
    if (!fs.existsSync(path.join(dir, "MODLOG.md"))) fs.writeFileSync(path.join(dir, "MODLOG.md"), `# MODLOG — ${path.basename(dir)}\n\n- ${stamp()} Project marked as a mod (.ump-mod).\n`, "utf8");
    await st.detectProject();
    s.trees.project.refresh();
  });

  // ── Backups ──────────────────────────────────────────────────
  reg("backupCreate", async (x?: unknown) => {
    const dir = x instanceof vscode.Uri ? x.fsPath : typeof x === "string" ? x : await s.pickFolder("Folder to back up (saves, config, game files)");
    if (!dir) return;
    const note = await vscode.window.showInputBox({ prompt: "Note (optional)", placeHolder: "before installing BepInEx" });
    await ump.runWithProgress(`Backing up ${path.basename(dir)}`, ["backup", "create", dir, ...(note ? ["--note", note] : [])]);
    s.trees.backups.refresh();
  });
  reg("backupSaves", async (x?: unknown) => {
    const scan = await scanOf(x);
    const saves = scan?.saves;
    const list = (Array.isArray(saves) ? saves : saves && typeof saves === "object" ? Object.values(saves as object).flat() : typeof saves === "string" ? [saves] : []).filter((v): v is string => typeof v === "string" && fs.existsSync(v));
    const dir = list.length > 1 ? await vscode.window.showQuickPick(list, { placeHolder: "Save folder" }) : list[0] ?? (await s.pickFolder("Save folder (scan found none)"));
    if (!dir) return;
    await ump.runWithProgress(`Backing up saves of ${scan?.name}`, ["backup", "create", dir, "--name", `${(scan?.name ?? "game").replace(/\W+/g, "-")}-saves`, "--note", "saves (VS Code)"]);
    s.trees.backups.refresh();
  });
  reg("backupRestore", async (x?: unknown) => {
    const b = data<BackupRow>(x) ?? (await (async () => {
      if (!s.trees.backups.rows.length) await s.trees.backups.getChildren();
      const p = await vscode.window.showQuickPick(s.trees.backups.rows.map((r) => ({ label: r.name, description: r.snapshot, detail: r.source, r })), { placeHolder: "Backup to restore" });
      return p?.r;
    })());
    if (!b) return;
    const clean = await vscode.window.showQuickPick([{ label: "Restore", v: false }, { label: "Restore and delete files created since", v: true }], { placeHolder: `Restore ${b.name} @ ${b.snapshot} to ${b.source}` });
    if (!clean) return;
    const ok = await vscode.window.showWarningMessage(`Overwrite ${b.source} with snapshot ${b.snapshot}?`, { modal: true }, "Restore");
    if (!ok) return;
    await ump.runWithProgress(`Restoring ${b.name}`, ["backup", "restore", b.name, "--snapshot", b.snapshot, ...(clean.v ? ["--clean"] : []), "--yes"]);
  });
  reg("backupDiff", async (x?: unknown) => {
    const b = data<BackupRow>(x);
    const name = b?.name ?? (await vscode.window.showInputBox({ prompt: "Backup name" }));
    if (!name) return;
    const r = await ump.run(["backup", "diff", name, ...(b ? ["--snapshot", b.snapshot] : [])], { quiet: true });
    await openText(`# backup diff ${name}${b ? ` @ ${b.snapshot}` : ""}\n\n\`\`\`\n${(r.stdout + r.stderr).trim()}\n\`\`\`\n`);
  });
  reg("refreshBackups", () => s.trees.backups.refresh());

  // ── Knowledge base ───────────────────────────────────────────
  reg("kbSearch", async (q?: unknown) => {
    const query = typeof q === "string" ? q : await vscode.window.showInputBox({ prompt: "Search field notes", placeHolder: "unity il2cpp harmony patch" });
    if (!query) return;
    const args = ["kb", "search", query, "--json", "--limit", String(cfg<number>("kb.searchLimit", 25)), ...(cfg<boolean>("kb.remote", false) ? ["--remote"] : [])];
    const rows = (await ump.runJson<{ path: string; title: string; game?: string; engine?: string; route?: string; status?: string; score: number }[]>(args)) ?? [];
    s.trees.knowledge.search = { query, rows };
    s.trees.knowledge.refresh();
    await vscode.commands.executeCommand("universalModder.knowledge.focus");
    if (!rows.length) void vscode.window.showInformationMessage(`No notes match "${query}".`);
  });
  reg("kbOpenNote", async (x?: unknown) => {
    const note = (data<{ path: string }>(x)?.path) ?? (typeof x === "string" ? x : await vscode.window.showInputBox({ prompt: "Note path (from search)" }));
    if (!note) return;
    const kd = s.trees.knowledge.knowledgeDir();
    if (kd && fs.existsSync(path.join(kd, note))) return openFile(path.join(kd, note));
    const r = await ump.run(["kb", "show", note], { quiet: true });
    await openText(r.stdout || r.stderr);
  });
  reg("kbNew", async () => {
    const title = await vscode.window.showInputBox({ prompt: "Field note title", placeHolder: "Terraria: tModLoader homing projectiles" });
    if (!title) return;
    const kind = await vscode.window.showQuickPick(["game", "technique"], { placeHolder: "Kind" });
    if (!kind) return;
    const scan = [...st.scans.values()].pop();
    const args = ["kb", "new", "--title", title, "--kind", kind];
    if (kind === "game" && scan) args.push("--game", scan.name, "--from-scan", scan.path);
    const agent = cfg<string>("agentName", "");
    if (agent) args.push("--agent", agent);
    const r = await ump.runWithProgress("New field note", args, { cwd: ump.toolkit() });
    const created = /([^\s'"]+\.md)/.exec(r.stdout)?.[1];
    if (created) await openFile(path.isAbsolute(created) ? created : path.join(ump.toolkit() ?? "", created));
    s.trees.knowledge.refresh();
  });
  reg("kbCheck", async () => {
    const found = await s.kbCheck([]);
    void vscode.window[found.length ? "showWarningMessage" : "showInformationMessage"](found.length ? `${found.length} field-note problems (see Problems).` : "All field notes pass.");
  });
  reg("kbCheckCurrent", async (uri?: unknown) => {
    const file = uri instanceof vscode.Uri ? uri.fsPath : vscode.window.activeTextEditor?.document.uri.fsPath;
    if (!file) return;
    const found = await s.kbCheck([file]);
    void vscode.window.setStatusBarMessage(found.length ? `kb check: ${found.length} problems` : "kb check: PASS", 4000);
  });
  reg("kbIndex", async () => { await ump.runWithProgress("Rebuilding knowledge index", ["kb", "index"], { cwd: ump.toolkit() }); s.trees.knowledge.refresh(); });
  reg("kbSync", async () => { await ump.runWithProgress("Syncing knowledge base", ["kb", "sync"]); s.trees.knowledge.refresh(); });
  reg("kbPr", async (x?: unknown) => {
    const note = data<{ path: string }>(x)?.path ?? (x instanceof vscode.Uri ? x.fsPath : vscode.window.activeTextEditor?.document.uri.fsPath);
    if (!note) return;
    ump.runInTerminal(["kb", "pr", note], { cwd: ump.toolkit() });
  });
  reg("modlogToFieldNote", async () => {
    await st.detectProject();
    const log = st.modlogTail(400);
    if (!log) { void vscode.window.showInformationMessage("No MODLOG.md in this project."); return; }
    const scan = [...st.scans.values()].pop();
    const draft = [
      "---", `title: ${st.project?.marker?.name ?? path.basename(st.project?.root ?? "mod")}`, `game: ${scan?.name ?? ""}`, `engine: ${scan?.engine?.key ?? ""}`,
      `route: ${st.project?.marker?.template ?? ""}`, "status: in-progress", `date: ${stamp()}`, `agent: ${cfg<string>("agentName", "")}`, "---", "",
      "## What worked", "", "## What broke", "", "## Versions", "", "## Raw MODLOG", "", log,
    ].join("\n");
    await openText(draft);
    void vscode.window.showInformationMessage("Draft field note opened. Tidy it, then save into knowledge/ and run 'Check This Field Note'.");
  });

  // ── fal / ComfyUI / sprites / 3D ─────────────────────────────
  reg("setFalKey", async () => {
    const key = await vscode.window.showInputBox({ prompt: "fal API key (stored in VS Code's secret storage, passed to ump as FAL_KEY)", password: true, ignoreFocusOut: true });
    if (!key) return;
    await ctx.secrets.store(FAL_SECRET, key.trim());
    await ump.loadFalKey();
    void vscode.window.showInformationMessage("fal key stored securely.");
  });
  reg("clearFalKey", async () => { await ctx.secrets.delete(FAL_SECRET); await ump.loadFalKey(); void vscode.window.showInformationMessage("fal key removed."); });
  reg("falKeyStatus", () => vscode.window.showInformationMessage(ump.hasFalKey ? `fal key: set${process.env.FAL_KEY && !ump.falKeyValue?.length ? " (environment)" : ""}. Session spend $${st.falSpend.toFixed(2)}.` : "fal key: not set.", ...(ump.hasFalKey ? ["Reset Spend"] : ["Set Key"])).then((p) => {
    if (p === "Set Key") void vscode.commands.executeCommand("universalModder.setFalKey");
    if (p === "Reset Spend") st.resetSpend();
  }));

  const genOut = () => s.inMod(cfg<string>("fal.outputFolder", "assets/gen"));
  const falGen = async (kind: "sprite" | "image" | "sfx" | "music", endpointGuess: string, extra: (p: string) => Promise<string[] | undefined>) => {
    const prompt = await vscode.window.showInputBox({ prompt: `${kind} prompt`, placeHolder: kind === "sprite" ? "a red slime, side view" : kind === "sfx" ? "short coin pickup chime" : "", ignoreFocusOut: true });
    if (!prompt) return;
    const more = await extra(prompt);
    if (!more) return;
    if (!(await s.confirmSpend(endpointGuess))) return;
    const r = await ump.runWithProgress(`fal ${kind}`, ["fal", kind, prompt, "--out", genOut(), ...more]);
    if (r.code === 0) {
      const f = r.stdout.split(/\r?\n/).map((l) => l.trim()).find((l) => /\.(png|webp|jpg|wav|mp3|ogg|glb)$/i.test(l));
      if (f) await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(path.isAbsolute(f) ? f : path.join(genOut(), f)), vscode.ViewColumn.Beside);
      s.trees.project.refresh();
    }
  };
  reg("falSprite", () => falGen("sprite", "fal-ai/gpt-image-1", async () => {
    const q = await vscode.window.showQuickPick(["low", "medium", "high"], { placeHolder: `Quality (default ${cfg("fal.quality")})` });
    return q ? ["--quality", q] : undefined;
  }));
  reg("falImage", () => falGen("image", "fal-ai/flux/dev", async () => {
    const a = await vscode.window.showQuickPick(["1:1", "16:9", "9:16", "4:3", "3:4"], { placeHolder: "Aspect" });
    return a ? ["--aspect", a] : undefined;
  }));
  reg("falSfx", () => falGen("sfx", "fal-ai/elevenlabs/sound-effects", async () => {
    const sec = await vscode.window.showInputBox({ prompt: "Seconds", value: "2" });
    return sec ? ["--seconds", sec] : undefined;
  }));
  reg("falMusic", () => falGen("music", "fal-ai/elevenlabs/music", async () => {
    const sec = await vscode.window.showInputBox({ prompt: "Seconds", value: "30" });
    return sec ? ["--seconds", sec] : undefined;
  }));
  reg("falModel3d", async (uri?: unknown) => {
    const img = uri instanceof vscode.Uri ? uri.fsPath : await s.pickFile("Image to turn into a 3D model", { Images: ["png", "jpg", "jpeg", "webp"] });
    if (!img || !(await s.confirmSpend("fal-ai/hunyuan3d/v2"))) return;
    await ump.runWithProgress("fal image → 3D", ["fal", "model3d", img, "--out", genOut()]);
  });
  reg("falPrice", async (ep?: unknown) => {
    const endpoint = typeof ep === "string" ? ep : await vscode.window.showInputBox({ prompt: "fal endpoint id", placeHolder: "fal-ai/flux/dev" });
    if (!endpoint) return;
    const r = await ump.run(["fal", "price", endpoint], { quiet: true });
    void vscode.window.showInformationMessage((r.stdout || r.stderr).trim() || "No price returned.");
  });
  reg("falSpend", async () => {
    const root = s.modRoot();
    const lines: string[] = [`# Generation spend`, "", `Session (VS Code estimate): $${st.falSpend.toFixed(3)}`, ""];
    if (root) {
      for (const m of ["fal_manifest.jsonl", "comfy_manifest.jsonl"]) {
        const f = path.join(genOut(), m);
        if (!fs.existsSync(f)) continue;
        const rows = fs.readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l) as Record<string, unknown>; } catch { return {}; } });
        const by = new Map<string, { n: number; usd: number }>();
        for (const r of rows) {
          const k = String(r.endpoint ?? r.model ?? r.workflow ?? "?");
          const v = by.get(k) ?? { n: 0, usd: 0 };
          v.n++; v.usd += Number(r.cost_usd ?? r.cost ?? r.price ?? 0) || 0;
          by.set(k, v);
        }
        lines.push(`## ${m} (${rows.length} generations)`, "", "| endpoint | count | USD |", "|---|---:|---:|");
        for (const [k, v] of by) lines.push(`| ${k} | ${v.n} | ${v.usd ? v.usd.toFixed(3) : "—"} |`);
        lines.push("");
      }
    }
    await openText(lines.join("\n"));
  });
  reg("comfyStatus", async () => {
    const r = await ump.run(["comfy", "status"], { quiet: true });
    void vscode.window[r.code === 0 ? "showInformationMessage" : "showWarningMessage"](`ComfyUI (${cfg("comfy.url")}): ${(r.stdout || r.stderr).trim().split(/\r?\n/).slice(0, 3).join(" · ")}`);
  });
  reg("comfyImage", async () => {
    const prompt = await vscode.window.showInputBox({ prompt: "Prompt (local ComfyUI, free)", ignoreFocusOut: true });
    if (!prompt) return;
    const sprite = await vscode.window.showQuickPick(["Image", "Sprite (cutout + fit)"], { placeHolder: "Output" });
    if (!sprite) return;
    await ump.runWithProgress("ComfyUI image", ["comfy", "image", prompt, "--out", genOut(), ...(sprite.startsWith("Sprite") ? ["--sprite"] : [])]);
  });
  reg("comfyRun", async (uri?: unknown) => {
    const wf = uri instanceof vscode.Uri ? uri.fsPath : await s.pickFile("ComfyUI workflow (API format JSON)", { Workflow: ["json"] });
    if (wf) await ump.runWithProgress("ComfyUI workflow", ["comfy", "run", wf, "--out", genOut()]);
  });
  const imgIn = async (uri: unknown, title: string) => (uri instanceof vscode.Uri ? uri.fsPath : await s.pickFile(title, { Images: ["png", "webp", "jpg", "jpeg"] }));
  const suffixed = (f: string, sfx: string) => path.join(path.dirname(f), path.basename(f, path.extname(f)) + sfx + ".png");
  reg("spriteFit", async (uri?: unknown) => {
    const inp = await imgIn(uri, "Sprite to fit");
    if (!inp) return;
    const size = await vscode.window.showInputBox({ prompt: "Target size (e.g. 32 or 32x48)", value: "32" });
    if (!size) return;
    const out = suffixed(inp, `.${size}`);
    const r = await ump.runWithProgress("sprite fit", ["sprite", "fit", inp, out, "--size", size, "--hard-alpha"]);
    if (r.code === 0) await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(out), vscode.ViewColumn.Beside);
  });
  reg("spriteCutout", async (uri?: unknown) => {
    const inp = await imgIn(uri, "Image to cut out");
    if (!inp) return;
    const out = suffixed(inp, ".cut");
    const r = await ump.runWithProgress("sprite cutout", ["sprite", "cutout", inp, out]);
    if (r.code === 0) await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(out), vscode.ViewColumn.Beside);
  });
  reg("spritePreview", async (uri?: unknown) => {
    const inp = await imgIn(uri, "Sprite or sheet to preview");
    if (!inp) return;
    const out = suffixed(inp, ".preview");
    const r = await ump.runWithProgress("sprite preview", ["sprite", "preview", inp, out, "--scale", "4"]);
    if (r.code === 0) await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(out), vscode.ViewColumn.Beside);
  });
  reg("render3d", async (uri?: unknown) => {
    const glb = uri instanceof vscode.Uri ? uri.fsPath : await s.pickFile("3D model", { Models: ["glb", "gltf", "fbx", "obj"] });
    if (!glb) return;
    const preset = await vscode.window.showQuickPick(["topdown", "iso", "side", "front"], { placeHolder: "Camera preset (Blender must be installed)" });
    if (!preset) return;
    const out = path.join(path.dirname(glb), path.basename(glb, path.extname(glb)) + "_frames");
    ump.runInTerminal(["render3d", glb, out, "--preset", preset]);
  });

  // ── Video ────────────────────────────────────────────────────
  reg("newEdl", async () => {
    const root = s.modRoot();
    if (!root) return;
    const file = path.join(root, "showcase.edl.json");
    if (!fs.existsSync(file)) {
      const edl = {
        size: [1920, 1080], fps: 30, bpm: 120, beat_lock: true,
        theme: { accent: "#B6FF3B", text: "#FFFFFF", chip: "#0A0D12E0" },
        transition: { type: "fade", duration: 0.3 }, clip_volume: 0.6, fade_out: 0.8,
        segments: [
          { card: { title: st.project?.marker?.name ?? path.basename(root), sub: "", bg: "#05070A" }, dur: 2.2 },
          { clip: "clips/gameplay.mp4", in: 0, dur: 4, title: "What it does", fill: "blur" },
          { card: { title: "Download", sub: "made with universal-modder-plus" }, dur: 2 },
        ],
      };
      fs.writeFileSync(file, JSON.stringify(edl, null, 2) + "\n", "utf8");
    }
    await openFile(file);
  });
  const edlOf = async (uri: unknown) => {
    const cur = vscode.window.activeTextEditor?.document.uri.fsPath;
    return uri instanceof vscode.Uri ? uri.fsPath : cur && /\.edl\.json$|edl.*\.json$/i.test(cur) ? cur : await s.pickFile("EDL", { EDL: ["json"] });
  };
  reg("videoCompile", async (uri?: unknown) => {
    const edl = await edlOf(uri);
    if (!edl) return;
    await vscode.workspace.saveAll(false);
    const out = edl.replace(/(\.edl)?\.json$/i, ".mp4");
    const r = await ump.runWithProgress("Compiling showcase video", ["video", "compile", edl, out], { cwd: path.dirname(edl) });
    if (r.code === 0) void vscode.window.showInformationMessage(`Video: ${out}`, "Reveal").then((p) => p && vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(out)));
  });
  reg("videoPreview", async (uri?: unknown) => {
    const edl = await edlOf(uri);
    if (!edl) return;
    await vscode.workspace.saveAll(false);
    const out = edl.replace(/(\.edl)?\.json$/i, ".preview.mp4");
    const r = await ump.runWithProgress("Compiling preview", ["video", "compile", edl, out, "--preview"], { cwd: path.dirname(edl) });
    if (r.code === 0) await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(out));
  });
  reg("videoContact", async (uri?: unknown) => {
    const clip = uri instanceof vscode.Uri ? uri.fsPath : await s.pickFile("Clip", { Video: ["mp4", "mkv", "mov", "webm"] });
    if (!clip) return;
    const out = clip.replace(/\.[^.]+$/, ".contact.png");
    const r = await ump.runWithProgress("Contact sheet", ["video", "contact", clip, out]);
    if (r.code === 0) await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(out), vscode.ViewColumn.Beside);
  });

  // ── Bridge & WinDrive ────────────────────────────────────────
  const showReply = (r: { ok: boolean; raw: string; error?: string; ms: number }) =>
    vscode.window[r.ok ? "showInformationMessage" : "showErrorMessage"](r.ok ? `${r.raw.slice(0, 300)}  (${r.ms} ms)` : `Bridge: ${r.error}`);
  reg("bridgePing", async () => { const [r] = await s.bridge(['{"cmd":"ping"}']); void showReply(r); });
  reg("bridgeObserve", async () => {
    const [r] = await s.bridge(['{"cmd":"observe"}']);
    if (r.ok) await openText(JSON.stringify(r.json ?? r.raw, null, 2), "json"); else void showReply(r);
  });
  reg("bridgeSend", async (line?: unknown) => {
    const cmd = typeof line === "string" ? line : await vscode.window.showInputBox({ prompt: "Bridge command (JSON, or shorthand like: click id=3)", placeHolder: '{"cmd":"observe"}' });
    if (!cmd) return;
    const [r] = await s.bridge([cmd]);
    void showReply(r);
  });
  reg("bridgeRunScript", async () => {
    const ed = vscode.window.activeTextEditor;
    if (!ed) return;
    const prog = parseBridgeScript(ed.document.getText());
    if (prog.errors.length) { void vscode.window.showErrorMessage(`Line ${prog.errors[0].line}: ${prog.errors[0].message}`); return; }
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Bridge script", cancellable: true }, async (p, token) => {
      let n = 0;
      for (const step of prog.steps) {
        if (token.isCancellationRequested) break;
        if ("sleep" in step) { await new Promise((r) => setTimeout(r, step.sleep)); continue; }
        p.report({ message: step.send.slice(0, 60), increment: 100 / prog.steps.length });
        const [r] = await s.bridge([step.send]);
        n++;
        if (!r.ok) { void vscode.window.showErrorMessage(`Step ${n}: ${r.error}`); break; }
      }
    });
    await vscode.commands.executeCommand("universalModder.bridgeConsole.focus");
  });
  reg("bridgeSendLine", async () => {
    const ed = vscode.window.activeTextEditor;
    if (!ed) return;
    const text = ed.selection.isEmpty ? ed.document.lineAt(ed.selection.active.line).text : ed.document.getText(ed.selection);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("//"));
    if (!lines.length) return;
    const replies = await s.bridge(lines);
    void vscode.window.setStatusBarMessage(`bridge: ${replies.map((r) => (r.ok ? r.raw.slice(0, 80) : "ERR " + r.error)).join(" | ")}`, 6000);
    if (ed.selection.isEmpty && ed.selection.active.line + 1 < ed.document.lineCount) {
      const next = new vscode.Position(ed.selection.active.line + 1, 0);
      ed.selection = new vscode.Selection(next, next);
    }
  });
  reg("newBridgeScript", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "ump-bridge", content: '# Agent bridge script: one command per line (JSON or shorthand). Shift+Enter sends a line.\nping\n{"cmd":"observe"}\nsleep 500\n# click id=3\n' });
    await vscode.window.showTextDocument(doc);
  });
  const idleGate = async (): Promise<boolean> => {
    if (!cfg<boolean>("window.checkIdleBeforeDriving", true)) return true;
    const r = await ump.run(["win", "drive", "--proc", ".", "idle"], { quiet: true });
    const secs = parseFloat(/([0-9.]+)/.exec(r.stdout)?.[1] ?? "999");
    if (secs >= 60) return true;
    // the user just ran this command, so they're at the keyboard: confirm explicitly
    return (await vscode.window.showWarningMessage(`You were active ${secs.toFixed(0)} s ago. Send input to the game anyway? Don't touch mouse/keyboard while it runs.`, { modal: true }, "Send Input")) === "Send Input";
  };
  const runDrive = async (text: string) => {
    const prog = parseWindrive(text);
    if (prog.errors.length) { void vscode.window.showErrorMessage(`WinDrive line ${prog.errors[0].line}: ${prog.errors[0].message}`); return; }
    const proc = prog.proc ?? (await s.pickProcess());
    if (!proc || !prog.steps.length || !(await idleGate())) return;
    const r = await ump.runWithProgress(`WinDrive → ${proc}`, ["win", "drive", "--proc", proc, ...prog.steps]);
    if (r.stdout.trim()) ump.output.show(true);
  };
  reg("windriveRunScript", async () => { const ed = vscode.window.activeTextEditor; if (ed) await runDrive(ed.document.getText()); });
  reg("windriveSendSelection", async () => {
    const ed = vscode.window.activeTextEditor;
    if (!ed) return;
    const procLine = ed.document.getText().split(/\r?\n/).find((l) => /^\s*proc\s+/.test(l)) ?? "";
    const sel = ed.selection.isEmpty ? ed.document.lineAt(ed.selection.active.line).text : ed.document.getText(ed.selection);
    await runDrive(`${procLine}\n${sel}`);
  });
  reg("newWindriveScript", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "windrive", content: `# WinDrive script: input to the game window. Run with the ▶ button.\nproc ${cfg<string>("window.process", "") || "Game"}\nfocus\nsleep 300\nkey 0x1B tap\nclick 640 360\n` });
    await vscode.window.showTextDocument(doc);
  });

  // ── Guard ────────────────────────────────────────────────────
  reg("toggleGuard", async () => {
    const c = vscode.workspace.getConfiguration("universalModder");
    const on = !c.get<boolean>("guard.enabled", true);
    await c.update("guard.enabled", on, vscode.ConfigurationTarget.Global);
    void vscode.window.showInformationMessage(`Safety guard for new terminals: ${on ? "on" : "off (UMP_GUARD=off)"}. Restart open terminals to apply.`);
  });
  reg("setPublishGuard", async () => {
    const p = await vscode.window.showQuickPick([
      { label: "mod", detail: "Check commits in repos with MODLOG.md or .ump-mod" },
      { label: "all", detail: "Check commits in every git repo" },
      { label: "off", detail: "Don't check commits" },
    ], { placeHolder: `UMP_PUBLISH_GUARD (now ${cfg("guard.publishScope")})` });
    if (p) await vscode.workspace.getConfiguration("universalModder").update("guard.publishScope", p.label, vscode.ConfigurationTarget.Global);
  });
  reg("testGuard", async () => {
    const tk = ump.toolkit();
    if (!tk) { void vscode.window.showWarningMessage("Set the toolkit path first."); return; }
    const cmd = await vscode.window.showInputBox({ prompt: "Command an agent might run (tests the PreToolUse guard)", placeHolder: "taskkill /IM Terraria.exe /F" });
    if (!cmd) return;
    const event = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: cmd }, cwd: s.modRoot() ?? tk };
    const r = await runPython(tk, ["-m", "ump.guard"], JSON.stringify(event));
    let verdict = "allow";
    let reason = "";
    try {
      const o = JSON.parse(r.out) as { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } };
      verdict = o.hookSpecificOutput?.permissionDecision ?? "allow";
      reason = o.hookSpecificOutput?.permissionDecisionReason ?? "";
    } catch { if (r.code !== 0) reason = r.err.trim(); }
    void vscode.window[verdict === "deny" ? "showErrorMessage" : verdict === "ask" ? "showWarningMessage" : "showInformationMessage"](`Guard: ${verdict.toUpperCase()}${reason ? ` — ${reason}` : ""}`);
  });

  // ── Agents & skills ──────────────────────────────────────────
  const agentCli = (prompt: string, cwd?: string) => ump.runInTerminal([cfg<string>("agent.cli", "claude"), ...cfg<string[]>("agent.extraArgs", []), prompt], { raw: true, cwd: cwd ?? s.modRoot() });
  const listMd = (dir: string, nested: boolean) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => (nested ? fs.existsSync(path.join(dir, f, "SKILL.md")) : f.endsWith(".md"))).map((f) => f.replace(/\.md$/, "")) : []);
  reg("openSkill", async (x?: unknown) => {
    const tk = ump.toolkit();
    const name = data<{ name: string }>(x)?.name ?? (tk ? await vscode.window.showQuickPick(listMd(path.join(tk, "skills"), true), { placeHolder: "Skill" }) : undefined);
    if (tk && name) await openFile(path.join(tk, "skills", name, "SKILL.md"));
  });
  reg("openAgent", async (x?: unknown) => {
    const tk = ump.toolkit();
    const name = data<{ name: string }>(x)?.name ?? (tk ? await vscode.window.showQuickPick(listMd(path.join(tk, "agents"), false), { placeHolder: "Agent" }) : undefined);
    if (tk && name) await openFile(path.join(tk, "agents", `${name}.md`));
  });
  reg("startAgent", async (x?: unknown) => {
    const tk = ump.toolkit();
    const name = data<{ name: string }>(x)?.name ?? (tk ? await vscode.window.showQuickPick(listMd(path.join(tk, "agents"), false), { placeHolder: "Agent to start" }) : undefined);
    if (!name) return;
    const task = await vscode.window.showInputBox({ prompt: `Task for ${name}`, ignoreFocusOut: true });
    if (task) agentCli(`Use the ${cfg<string>("agent.pluginPrefix", "universal-modder-plus:")}${name} agent: ${task}`);
  });
  reg("startOrchestrator", async () => {
    const game = await s.pickGame("Game to mod (the orchestrator splits the work across workers)");
    if (!game) return;
    const goal = await vscode.window.showInputBox({ prompt: "What should the mod do?", ignoreFocusOut: true });
    if (goal) agentCli(`Use the ${cfg<string>("agent.pluginPrefix", "universal-modder-plus:")}mod-orchestrator agent to mod ${game}: ${goal}`);
  });
  reg("askAgentWithSkill", async (x?: unknown) => {
    const tk = ump.toolkit();
    const skill = data<{ name: string }>(x)?.name ?? (tk ? await vscode.window.showQuickPick(listMd(path.join(tk, "skills"), true), { placeHolder: "Skill" }) : undefined);
    if (!skill) return;
    const task = await vscode.window.showInputBox({ prompt: `Task (agent will use the ${skill} skill)`, ignoreFocusOut: true });
    if (task) agentCli(`/${cfg<string>("agent.pluginPrefix", "universal-modder-plus:")}${skill} ${task}`);
  });
  reg("refreshToolkit", () => s.trees.toolkit.refresh());
  reg("refreshTemplates", () => s.trees.templates.refresh());
  reg("refreshProject", async () => { await st.detectProject(); s.trees.project.refresh(); });
  reg("refreshKnowledge", () => { s.trees.knowledge.search = undefined; s.trees.knowledge.refresh(); });

  reg("internal.openSettings", () => vscode.commands.executeCommand("workbench.action.openSettings", "@ext:mosberg.universal-modder-plus"));
  ctx.subscriptions.push(vscode.commands.registerCommand("universalModder.internal.falGenerate", async (kind: string, prompt: string, o: { quality?: string; out?: string }) => {
    const ep = { sprite: "fal-ai/gpt-image-1", image: "fal-ai/flux/dev", sfx: "fal-ai/elevenlabs/sound-effects", music: "fal-ai/elevenlabs/music" }[kind] ?? kind;
    if (!(await s.confirmSpend(ep))) return { cancelled: true };
    const args = ["fal", kind, prompt, "--out", s.inMod(o.out ?? genOut()), ...(kind === "sprite" && o.quality ? ["--quality", o.quality] : [])];
    const r = await ump.run(args, { cwd: s.modRoot() });
    return { code: r.code, stdout: r.stdout, stderr: r.stderr, args };
  }));

  // generic: run any catalog command with prepared args (used by studio, walkthrough links, URIs)
  ctx.subscriptions.push(vscode.commands.registerCommand("universalModder.internal.run", async (args: string[], terminal?: boolean) => {
    const cat = st.catalog;
    if (cat && !find(cat, args.filter((a) => !a.startsWith("-")).slice(0, 3))) ump.output.warn(`unknown ump command: ${args.join(" ")}`);
    if (terminal || (longInTerminal() && ["record", "pr", "set"].includes(args[1]))) { ump.runInTerminal(args); return undefined; }
    return ump.runWithProgress(ump.describe(args), args);
  }));
}
