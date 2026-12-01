// Language-model integration: 12 ump_* tools for agent mode, the @modder chat participant, and fal's MCP server.
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { isMutating } from "./pure/catalog";
import { parseShotPaths } from "./pure/parse";
import { Services } from "./services";
import { cfg } from "./ump";

const text = (t: string) => new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(t)]);
const clip = (t: string, n = 12000) => (t.length > n ? t.slice(0, n) + `\n… (${t.length - n} more characters)` : t);

type ToolImpl = {
  run: (input: Record<string, unknown>, token: vscode.CancellationToken) => Promise<string>;
  confirm?: (input: Record<string, unknown>) => { title: string; message: string } | undefined;
  progress?: (input: Record<string, unknown>) => string;
};

function tools(s: Services): Record<string, ToolImpl> {
  const { ump, st } = s;
  const run = async (args: string[], token?: vscode.CancellationToken, cwd?: string) => {
    const r = await ump.run(args, { token, cwd: cwd ?? s.modRoot() });
    return `$ ${ump.describe(args)}\nexit ${r.code}\n${clip(r.stdout)}${r.stderr.trim() ? `\n[stderr]\n${clip(r.stderr, 4000)}` : ""}`;
  };
  const ask = () => cfg<boolean>("tools.confirmRun", true);
  return {
    ump_project_context: {
      progress: () => "Reading the mod project",
      run: async () => {
        await st.detectProject();
        const p = st.project;
        const scan = [...st.scans.values()].pop();
        return JSON.stringify({
          toolkit: ump.toolkit() ?? null, modProject: p?.root ?? null, marker: p?.marker ?? null,
          modlogTail: st.modlogTail(cfg<number>("chat.modlogLines", 60)),
          lastScan: scan ? { name: scan.name, path: scan.path, engine: scan.engine, anti_cheat: scan.anti_cheat, routes: scan.routes, playbook: scan.playbook } : null,
          guard: { enabled: cfg("guard.enabled"), publishScope: cfg("guard.publishScope") },
          bridge: { host: cfg("bridge.host"), port: cfg("bridge.port") }, process: cfg("window.process") || null, falKey: ump.hasFalKey,
        }, null, 2);
      },
    },
    ump_scan: {
      progress: (i) => (i.game ? `Scanning ${i.game}` : "Listing installed games"),
      run: async (i) => {
        if (!i.game) { await st.refreshGames(); return JSON.stringify(st.games.map((g) => ({ name: g.name, store: g.store, appid: g.appid, path: g.path }))); }
        const r = await st.scan(String(i.game));
        return r ? JSON.stringify(r, null, 2) : `Scan failed for ${i.game}. Is it installed? Try an install path.`;
      },
    },
    ump_kb_search: {
      progress: (i) => `Searching field notes for "${i.query}"`,
      run: async (i) => {
        const args = ["kb", "search", String(i.query ?? ""), "--json", "--limit", String(cfg<number>("kb.searchLimit", 25))];
        if (i.engine) args.push("--engine", String(i.engine));
        if (i.route) args.push("--route", String(i.route));
        const rows = await ump.runJson<unknown[]>(args);
        return rows ? JSON.stringify(rows, null, 2) : "Search failed.";
      },
    },
    ump_kb_show: {
      progress: (i) => `Reading ${i.path}`,
      run: async (i) => {
        const kd = s.trees.knowledge.knowledgeDir();
        const f = kd ? path.join(kd, String(i.path)) : "";
        if (f && fs.existsSync(f)) return clip(fs.readFileSync(f, "utf8"), 30000);
        return (await ump.run(["kb", "show", String(i.path)], { quiet: true })).stdout || "Note not found.";
      },
    },
    ump_mod_templates: { progress: () => "Listing mod templates", run: async () => (await ump.run(["mod", "templates"], { quiet: true })).stdout },
    ump_mod_new: {
      progress: (i) => `Creating ${i.name} from ${i.template}`,
      confirm: (i) => ({ title: "Create mod?", message: `Create **${i.name}** from the \`${i.template}\` template${i.dir ? ` in \`${i.dir}\`` : ""}?` }),
      run: async (i, t) => {
        const parent = cfg<string>("modsFolder", "") || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
        const dir = i.dir ? String(i.dir) : path.join(parent, String(i.name));
        const args = ["mod", "new", String(i.template), String(i.name), "--dir", dir];
        if (i.game) args.push("--game", String(i.game));
        const author = cfg<string>("defaultAuthor", "");
        if (author) args.push("--author", author);
        const out = await run(args, t, parent);
        void st.detectProject().then(() => s.trees.project.refresh());
        return out;
      },
    },
    ump_publish_check: {
      progress: (i) => `Publish check ${i.folder}`,
      run: async (i) => {
        const r = await s.publishCheck(String(i.folder || s.modRoot() || "."), i.game ? String(i.game) : undefined);
        return `${r.summary}\n${r.findings.map((f) => `${f.severity.toUpperCase()} ${f.message}`).join("\n")}`;
      },
    },
    ump_backup_create: {
      progress: (i) => `Backing up ${i.folder}`,
      confirm: (i) => (ask() ? { title: "Back up folder?", message: `Snapshot \`${i.folder}\` with ump backup?` } : undefined),
      run: async (i, t) => {
        const out = await run(["backup", "create", String(i.folder), ...(i.name ? ["--name", String(i.name)] : []), "--note", "via language model tool"], t);
        s.trees.backups.refresh();
        return out;
      },
    },
    ump_bridge: {
      progress: (i) => `Bridge: ${String(i.command).slice(0, 60)}`,
      confirm: (i) => (ask() && !/^\s*(ping|\{"cmd"\s*:\s*"(ping|observe|state|actions)"\s*\})\s*$/.test(String(i.command))
        ? { title: "Send bridge command?", message: `Send \`${i.command}\` to the running game on port ${i.port ?? cfg("bridge.port")}?` } : undefined),
      run: async (i) => {
        const [r] = await s.bridge([String(i.command)], i.port ? Number(i.port) : undefined);
        return r.ok ? r.raw : `bridge error: ${r.error}. Is the game running with the mod and AGENT_BRIDGE_PORT set?`;
      },
    },
    ump_win_shot: {
      progress: (i) => `Screenshot ${i.process ?? cfg("window.process")}`,
      run: async (i, t) => {
        const proc = String(i.process || cfg<string>("window.process", ""));
        if (!proc) return "No process given and universalModder.window.process is empty.";
        const dir = s.inMod(cfg<string>("window.screenshotFolder", "shots"));
        fs.mkdirSync(dir, { recursive: true });
        const out = path.join(dir, `${proc.replace(/[^\w.-]+/g, "_")}-${Date.now()}.png`);
        const r = await ump.run(["win", "shot", out, "--exe", proc, "--scale", String(cfg<number>("window.screenshotScale", 0.33))], { token: t, quiet: true });
        if (r.code !== 0) return `screenshot failed: ${r.stderr.trim()}`;
        const files = parseShotPaths(r.stdout);
        return `Saved: ${(files.length ? files : [out]).join(", ")}. Open the scaled copy to look at it (attach it with #file or read it with your image tool).`;
      },
    },
    ump_fal_price: { progress: (i) => `Price of ${i.endpoint}`, run: async (i) => (await ump.run(["fal", "price", String(i.endpoint)], { quiet: true })).stdout || "No price." },
    ump_local: {
      progress: (i) => `LM Studio ${(i.args as string[] ?? []).join(" ")}`,
      confirm: (i) => {
        const args = (i.args as string[]) ?? [];
        const mutating = args[0] === "delegate" || args[0] === "load" || args[0] === "unload" || args[0] === "tune";
        return ask() && mutating
          ? { title: "Run local LM Studio command?", message: `\`ump local ${args.join(" ")}\`\n\nThis may load/unload models or let Cline change files.`
          } : undefined;
      },
      run: async (i, t) => run(["local", ...((i.args as string[]) ?? [])], t),
    },
    ump_run: {
      progress: (i) => `ump ${(i.args as string[] ?? []).join(" ")}`,
      confirm: (i) => {
        const args = (i.args as string[]) ?? [];
        const head = args.filter((a) => !a.startsWith("-")).slice(0, 3);
        const mut = [1, 2, 3].some((n) => isMutating(head.slice(0, n))) && !["scan", "kb search", "kb show", "win ps", "mod templates", "backup list"].includes(head.slice(0, 2).join(" ")) && head[0] !== "scan";
        return ask() && mut ? { title: "Run ump command?", message: `\`ump ${args.join(" ")}\`\n\nThis may change files, spend fal credits or send input to a game.` } : undefined;
      },
      run: async (i, t) => {
        const args = (i.args as string[]) ?? [];
        if (!args.length) return "Give arguments, e.g. [\"scan\",\"--list\",\"--json\"].";
        if (args[0] === "fal" && !["price", "search", "schema", "key", "result"].includes(args[1] ?? "")) {
          if (!(await s.confirmSpend(args[1] === "run" ? args[2] ?? "fal" : `fal ${args[1]}`))) return "The user declined the paid generation.";
        }
        return run(args, t);
      },
    },
  };
}

function registerTools(s: Services): void {
  for (const [name, impl] of Object.entries(tools(s))) {
    s.ctx.subscriptions.push(vscode.lm.registerTool<Record<string, unknown>>(name, {
      prepareInvocation(opts) {
        const c = impl.confirm?.(opts.input ?? {});
        return { invocationMessage: impl.progress?.(opts.input ?? {}), confirmationMessages: c ? { title: c.title, message: new vscode.MarkdownString(c.message) } : undefined };
      },
      async invoke(opts, token) {
        try { return text(await impl.run(opts.input ?? {}, token)); }
        catch (e) { return text(`error: ${(e as Error).message}`); }
      },
    }));
  }
}

const SYSTEM = `You are @modder, the Universal Modder Plus assistant inside VS Code. You help the user mod PC games they own, single-player/offline only.
Rules from the universal-modder-plus toolkit:
- Recon first: scan the game (ump_scan), read the engine playbook, search field notes (ump_kb_search) before inventing an approach.
- Never touch online/anti-cheat games; refuse multiplayer cheating. Back up saves (ump_backup_create) before the first launch with a mod.
- Build the smallest vertical slice that proves the route, then grow it. Log what happened in MODLOG.md.
- Kill game processes by exact PID only. Don't send input while the user is using the PC.
- Paid generation (fal) costs money: price it first (ump_fal_price) and say the cost.
- Before publishing, run ump_publish_check; never ship game files, decompiled code or keys.
Be concise. Prefer concrete commands, file paths and code.`;

const SLASH: Record<string, string> = {
  scan: "Scan the game the user names (ump_scan), then explain engine, anti-cheat, installed loaders and the best route in a few lines, and name the playbook to read.",
  kb: "Search field notes (ump_kb_search) for the user's topic, read the 1-3 best notes (ump_kb_show), and summarise what worked, versions and gotchas with note paths.",
  plan: "Write a mod plan: route and why, the vertical slice, files to create, assets needed (with cost), how to verify in-game, and the MODLOG entries to write. Use ump_project_context and ump_kb_search first.",
  new: "Pick the right loader template (ump_mod_templates) for the user's game and create the mod (ump_mod_new). Then list the next three steps.",
  triage: "Explain the crash: read the log the user gives (or ask which), find the first real exception, map it to the mod's code, and propose the fix. Search field notes for the error text.",
  verify: "Write VERIFY.md claims for the current mod: each claim observable in-game, with the bridge command or screenshot that proves it.",
  fieldnote: "Draft a knowledge-base field note from the MODLOG (ump_project_context): front matter (title, game, engine, route, status, date, agent), what worked, what broke, versions.",
  cost: "Estimate the generation cost of the assets the user lists: price each fal endpoint (ump_fal_price), multiply by counts, give a total and cheaper alternatives (ComfyUI local, lower quality).",
};

function registerChat(s: Services): void {
  const handler: vscode.ChatRequestHandler = async (request, chatCtx, stream, token) => {
    const model = request.model;
    const msgs: vscode.LanguageModelChatMessage[] = [vscode.LanguageModelChatMessage.User(SYSTEM)];
    // previous turns with @modder
    for (const t of chatCtx.history) {
      if (t instanceof vscode.ChatRequestTurn) msgs.push(vscode.LanguageModelChatMessage.User(t.prompt));
      else if (t instanceof vscode.ChatResponseTurn) {
        const txt = t.response.map((p) => (p instanceof vscode.ChatResponseMarkdownPart ? p.value.value : "")).join("");
        if (txt) msgs.push(vscode.LanguageModelChatMessage.Assistant(txt));
      }
    }
    await s.st.detectProject();
    if (cfg<boolean>("chat.includeModlog", true) && s.st.project) {
      msgs.push(vscode.LanguageModelChatMessage.User(`Current mod project: ${s.st.project.root} (template ${s.st.project.marker?.template ?? "?"})\nMODLOG tail:\n${s.st.modlogTail(cfg<number>("chat.modlogLines", 60))}`));
    }
    const scan = [...s.st.scans.values()].pop();
    if (scan) msgs.push(vscode.LanguageModelChatMessage.User(`Last scanned game: ${scan.name} — engine ${scan.engine?.label}, anti-cheat ${scan.anti_cheat.join(", ") || "none"}, routes ${scan.routes.map((r) => r.route ?? r.name).join(", ")}.`));
    for (const ref of request.references) {
      if (ref.value instanceof vscode.Uri) {
        try { msgs.push(vscode.LanguageModelChatMessage.User(`File ${ref.value.fsPath}:\n${clip(fs.readFileSync(ref.value.fsPath, "utf8"), 20000)}`)); } catch { /* binary or missing */ }
      } else if (ref.value instanceof vscode.Location) {
        const doc = await vscode.workspace.openTextDocument(ref.value.uri);
        msgs.push(vscode.LanguageModelChatMessage.User(`${ref.value.uri.fsPath}:\n${doc.getText(ref.value.range)}`));
      } else if (typeof ref.value === "string") msgs.push(vscode.LanguageModelChatMessage.User(ref.value));
    }
    if (request.command && SLASH[request.command]) msgs.push(vscode.LanguageModelChatMessage.User(`Task: ${SLASH[request.command]}`));
    msgs.push(vscode.LanguageModelChatMessage.User(request.prompt || (request.command ? `(/${request.command})` : "")));

    const umTools = vscode.lm.tools.filter((t) => t.name.startsWith("ump_"));
    for (let round = 0; round < 10 && !token.isCancellationRequested; round++) {
      const resp = await model.sendRequest(msgs, { tools: umTools, justification: "Universal Modder Plus uses the model to plan and run game-modding steps." }, token);
      const calls: vscode.LanguageModelToolCallPart[] = [];
      const said: (vscode.LanguageModelTextPart | vscode.LanguageModelToolCallPart)[] = [];
      for await (const part of resp.stream) {
        if (part instanceof vscode.LanguageModelTextPart) { stream.markdown(part.value); said.push(part); }
        else if (part instanceof vscode.LanguageModelToolCallPart) { calls.push(part); said.push(part); }
      }
      if (!calls.length) break;
      msgs.push(vscode.LanguageModelChatMessage.Assistant(said));
      const results: vscode.LanguageModelToolResultPart[] = [];
      for (const c of calls) {
        stream.progress(`Running ${c.name}…`);
        try {
          const r = await vscode.lm.invokeTool(c.name, { input: c.input, toolInvocationToken: request.toolInvocationToken }, token);
          results.push(new vscode.LanguageModelToolResultPart(c.callId, r.content));
        } catch (e) {
          results.push(new vscode.LanguageModelToolResultPart(c.callId, [new vscode.LanguageModelTextPart(`error: ${(e as Error).message}`)]));
        }
      }
      msgs.push(vscode.LanguageModelChatMessage.User(results));
    }
    // handy follow-up buttons
    if (request.command === "new" || request.command === "plan") stream.button({ command: "universalModder.openStudio", title: "Open Mod Studio", arguments: ["newmod"] });
    if (request.command === "verify") stream.button({ command: "universalModder.createVerifyBrief", title: "Create VERIFY.md" });
    if (request.command === "fieldnote") stream.button({ command: "universalModder.kbNew", title: "New field note" });
    return { metadata: { command: request.command } };
  };
  const p = vscode.chat.createChatParticipant("universalModder.modder", handler);
  p.iconPath = vscode.Uri.joinPath(s.ctx.extensionUri, "media", "icon.png");
  p.followupProvider = {
    provideFollowups(result) {
      const c = (result.metadata as { command?: string } | undefined)?.command;
      if (c === "scan") return [{ prompt: "plan a first mod for it", command: "plan", label: "Plan a mod" }, { prompt: "search notes for this engine", command: "kb", label: "Field notes" }];
      if (c === "plan") return [{ prompt: "create it", command: "new", label: "Create the mod" }, { prompt: "estimate asset cost", command: "cost", label: "Asset cost" }];
      if (c === "new") return [{ prompt: "write the verification claims", command: "verify", label: "Verification" }];
      return [];
    },
  };
  s.ctx.subscriptions.push(p);
}

function registerMcp(s: Services): void {
  const changed = new vscode.EventEmitter<void>();
  s.ctx.subscriptions.push(changed, s.ctx.secrets.onDidChange(() => changed.fire()),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("universalModder.fal.mcpServer")) changed.fire(); }));
  s.ctx.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider("universalModder.fal", {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: async () => {
      if (!cfg<boolean>("fal.mcpServer", true)) return [];
      const key = await s.ump.loadFalKey();
      return key ? [new vscode.McpHttpServerDefinition("fal", vscode.Uri.parse("https://mcp.fal.ai/mcp"), { Authorization: `Bearer ${key}` })] : [];
    },
    resolveMcpServerDefinition: async (def) => {
      const key = await s.ump.loadFalKey();
      if (!key) { void vscode.window.showWarningMessage("Set a fal key to use fal's MCP server.", "Set Key").then((p) => p && vscode.commands.executeCommand("universalModder.setFalKey")); return undefined; }
      return def;
    },
  }));
}

export function registerAi(s: Services): void {
  // Each piece needs a newer VS Code API; skip what the host doesn't have instead of failing activation.
  const tryReg = (name: string, f: () => void) => { try { f(); } catch (e) { s.ump.output.warn(`${name} unavailable: ${(e as Error).message}`); } };
  const api = vscode as unknown as { lm?: Record<string, unknown>; chat?: Record<string, unknown> };
  if (api.lm?.registerTool) tryReg("language model tools", () => registerTools(s));
  if (api.chat?.createChatParticipant) tryReg("@modder chat participant", () => registerChat(s));
  if (api.lm?.registerMcpServerDefinitionProvider) tryReg("fal MCP server", () => registerMcp(s));
}
