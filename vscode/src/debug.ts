// "ump-game" debugger: an inline Debug Adapter that launches the game through `ump win launch`,
// tails its log into the Debug Console, sends Debug Console input to the agent bridge,
// and kills the exact PID on stop. Pause = screenshot.
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { parsePs, parseShotPaths } from "./pure/parse";
import { Services } from "./services";
import { cfg } from "./ump";

interface LaunchArgs {
  steamAppId?: string; exe?: string; args?: string[]; process?: string; logFile?: string; errorPattern?: string;
  bridgePort?: number; env?: Record<string, string>; backupBeforeLaunch?: string; screenshotOnStop?: boolean; killOnStop?: boolean;
}

type DapMsg = { seq: number; type: string; command?: string; arguments?: Record<string, unknown>; request_seq?: number };

class GameAdapter implements vscode.DebugAdapter {
  private readonly emitter = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
  readonly onDidSendMessage = this.emitter.event;
  private seq = 1;
  private cfgArgs: LaunchArgs = {};
  private pid: number | undefined;
  private timers: NodeJS.Timeout[] = [];
  private logPos = 0;
  private errors = 0;
  private errRe: RegExp | undefined;
  private ended = false;

  constructor(private readonly s: Services) {}

  private send(m: Record<string, unknown>): void { this.emitter.fire({ seq: this.seq++, ...m } as vscode.DebugProtocolMessage); }
  private respond(req: DapMsg, body: Record<string, unknown> = {}, success = true, message?: string): void {
    this.send({ type: "response", request_seq: req.seq, command: req.command, success, message, body });
  }
  private out(text: string, category: "console" | "stdout" | "stderr" | "important" = "console"): void {
    this.send({ type: "event", event: "output", body: { category, output: text.endsWith("\n") ? text : text + "\n" } });
  }

  handleMessage(msg: vscode.DebugProtocolMessage): void {
    const m = msg as DapMsg;
    if (m.type !== "request") return;
    void this.dispatch(m).catch((e: Error) => this.respond(m, {}, false, e.message));
  }

  private async dispatch(m: DapMsg): Promise<void> {
    switch (m.command) {
      case "initialize":
        this.respond(m, { supportsConfigurationDoneRequest: true, supportsTerminateRequest: true, supportsEvaluateForHovers: false, supportsRestartRequest: false,
          supportsCompletionsRequest: true, completionTriggerCharacters: ["{", "\""] });
        this.send({ type: "event", event: "initialized" });
        break;
      case "launch":
        this.cfgArgs = (m.arguments ?? {}) as LaunchArgs;
        await this.launch();
        this.respond(m);
        break;
      case "configurationDone":
        this.respond(m);
        break;
      case "threads":
        this.respond(m, { threads: [{ id: 1, name: this.cfgArgs.process ? `${this.cfgArgs.process}${this.pid ? ` (pid ${this.pid})` : ""}` : "Game" }] });
        break;
      case "stackTrace":
        this.respond(m, { stackFrames: [], totalFrames: 0 });
        break;
      case "scopes":
        this.respond(m, { scopes: [] });
        break;
      case "variables":
        this.respond(m, { variables: [] });
        break;
      case "pause":
        // there's no real pause: take a screenshot instead and keep running
        this.respond(m);
        await this.screenshot();
        this.send({ type: "event", event: "continued", body: { threadId: 1, allThreadsContinued: true } });
        break;
      case "continue":
        this.respond(m, { allThreadsContinued: true });
        break;
      case "completions":
        this.respond(m, { targets: ["ping", '{"cmd":"observe"}', '{"cmd":"test"}', "!shot", "!ps", "!errors"].map((label) => ({ label })) });
        break;
      case "evaluate":
        await this.evaluate(m);
        break;
      case "terminate":
      case "disconnect":
        await this.stop(m.command === "terminate" || (m.arguments?.terminateDebuggee as boolean | undefined) !== false);
        this.respond(m);
        break;
      default:
        this.respond(m);
    }
  }

  private async launch(): Promise<void> {
    const a = this.cfgArgs;
    const { ump } = this.s;
    if (!a.steamAppId && !a.exe) throw new Error("Set steamAppId or exe in launch.json.");
    if (a.backupBeforeLaunch) {
      this.out(`Backing up ${a.backupBeforeLaunch}…`);
      const b = await ump.run(["backup", "create", a.backupBeforeLaunch, "--note", "before debug launch"], { quiet: true });
      this.out(b.code === 0 ? b.stdout.trim() : `backup failed: ${b.stderr.trim()}`, b.code === 0 ? "console" : "stderr");
      if (b.code !== 0) throw new Error("Backup failed; not launching.");
    }
    const env: Record<string, string> = { ...(a.env ?? {}) };
    const port = a.bridgePort ?? (cfg<boolean>("bridge.setPortOnLaunch", true) ? cfg<number>("bridge.port", 7878) : undefined);
    if (port) env.AGENT_BRIDGE_PORT = String(port);
    const args = ["win", "launch", ...(a.steamAppId ? ["--steam", a.steamAppId] : [a.exe!]), ...(a.args?.length ? ["--", ...a.args] : [])];
    this.out(`$ ${ump.describe(args)}${port ? `   (AGENT_BRIDGE_PORT=${port})` : ""}`, "important");
    const r = await ump.run(args, { quiet: true, env });
    if (r.code !== 0) throw new Error(`ump win launch failed: ${(r.stderr || r.stdout).trim()}`);
    if (a.steamAppId && a.env && Object.keys(a.env).length) this.out("Note: env vars don't reach games started through Steam.", "stderr");

    this.errRe = new RegExp((a.errorPattern ?? "\\b(error|exception|fatal|fail(ed)?)\\b").replace(/^\(\?i\)/, ""), "i");
    if (a.logFile) {
      this.logPos = fs.existsSync(a.logFile) ? fs.statSync(a.logFile).size : 0; // only new lines
      this.out(`Tailing ${a.logFile}`);
      this.timers.push(setInterval(() => this.pollLog(), Math.max(100, cfg<number>("debug.logPollMs", 500))));
    }
    if (a.process) this.timers.push(setInterval(() => void this.pollProcess(), 3000));
    else this.out("No \"process\" set: the session can't see the game exit or kill it on stop.", "stderr");
    this.out(`Type bridge commands below (ping, {"cmd":"observe"}). !shot screenshots, !ps lists windows, !errors counts log errors. Pause = screenshot.`);
  }

  private pollLog(): void {
    const f = this.cfgArgs.logFile!;
    try {
      if (!fs.existsSync(f)) return;
      const size = fs.statSync(f).size;
      if (size < this.logPos) this.logPos = 0; // rotated / truncated on game start
      if (size === this.logPos) return;
      const fd = fs.openSync(f, "r");
      const buf = Buffer.alloc(Math.min(size - this.logPos, 1 << 20));
      fs.readSync(fd, buf, 0, buf.length, this.logPos);
      fs.closeSync(fd);
      this.logPos += buf.length;
      for (const line of buf.toString("utf8").split(/\r?\n/)) {
        if (!line) continue;
        const bad = this.errRe?.test(line);
        if (bad) this.errors++;
        this.out(line, bad ? "stderr" : "stdout");
      }
    } catch { /* file locked mid-write: try next tick */ }
  }

  private async pollProcess(): Promise<void> {
    const name = this.cfgArgs.process!;
    const r = await this.s.ump.run(["win", "ps", name], { quiet: true });
    const rows = parsePs(r.stdout).filter((p) => new RegExp(name, "i").test(p.name));
    if (rows.length && !this.pid) {
      this.pid = rows[0].pid;
      this.out(`Game running: ${rows[0].name} pid ${this.pid} — "${rows[0].title}"`, "important");
      this.send({ type: "event", event: "process", body: { name: rows[0].name, systemProcessId: this.pid, isLocalProcess: true, startMethod: "launch" } });
      this.send({ type: "event", event: "thread", body: { reason: "started", threadId: 1 } });
    } else if (!rows.some((p) => p.pid === this.pid) && this.pid) {
      this.out(`Game exited (pid ${this.pid}). ${this.errors} error lines in the log.`, "important");
      this.pid = undefined;
      this.end();
    }
  }

  private async screenshot(): Promise<void> {
    const p = this.cfgArgs.process;
    if (!p) { this.out("Set \"process\" to take screenshots.", "stderr"); return; }
    const dir = this.s.inMod(cfg<string>("window.screenshotFolder", "shots"));
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `${p.replace(/[^\w.-]+/g, "_")}-${Date.now()}.png`);
    const r = await this.s.ump.run(["win", "shot", out, "--exe", p, "--scale", String(cfg<number>("window.screenshotScale", 0.33))], { quiet: true });
    const files = parseShotPaths(r.stdout);
    this.out(r.code === 0 ? `Screenshot: ${files.join(", ") || out}` : `Screenshot failed: ${r.stderr.trim()}`, r.code === 0 ? "console" : "stderr");
    if (r.code === 0) void vscode.commands.executeCommand("vscode.open", vscode.Uri.file(files[0] ?? out), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
  }

  private async evaluate(m: DapMsg): Promise<void> {
    const expr = String(m.arguments?.expression ?? "").trim();
    if (!expr) return this.respond(m, { result: "", variablesReference: 0 });
    if (expr === "!shot") { await this.screenshot(); return this.respond(m, { result: "ok", variablesReference: 0 }); }
    if (expr === "!errors") return this.respond(m, { result: `${this.errors} error lines`, variablesReference: 0 });
    if (expr === "!ps") { const r = await this.s.ump.run(["win", "ps"], { quiet: true }); return this.respond(m, { result: r.stdout.trim(), variablesReference: 0 }); }
    const [reply] = await this.s.bridge([expr], this.cfgArgs.bridgePort);
    if (!reply.ok) return this.respond(m, {}, false, `bridge: ${reply.error}`);
    let result = reply.raw;
    try { result = JSON.stringify(JSON.parse(reply.raw), null, 2); } catch { /* plain text */ }
    this.respond(m, { result, variablesReference: 0 });
  }

  private async stop(kill: boolean): Promise<void> {
    if (this.ended) return;
    if (this.cfgArgs.screenshotOnStop) await this.screenshot();
    if (kill && this.cfgArgs.killOnStop !== false && this.pid) {
      const r = await this.s.ump.run(["win", "kill", String(this.pid)], { quiet: true });
      this.out(r.code === 0 ? `Killed pid ${this.pid}.` : `Kill failed: ${r.stderr.trim()}`);
    }
    this.end();
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.send({ type: "event", event: "terminated" });
  }

  dispose(): void { this.timers.forEach(clearInterval); this.emitter.dispose(); }
}

export function registerDebugger(s: Services): void {
  s.ctx.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory("ump-game", {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new GameAdapter(s)),
    }),
    vscode.debug.registerDebugConfigurationProvider("ump-game", {
      resolveDebugConfiguration(_folder, config) {
        if (!config.type && !config.request) {
          // F5 with no launch.json: build one from the scanned game
          const scan = [...s.st.scans.values()].pop();
          if (!scan) { void vscode.window.showInformationMessage("Scan a game first, or add a ump-game launch configuration."); return undefined; }
          const exe = Object.keys(scan.executables ?? {})[0];
          return { type: "ump-game", request: "launch", name: `Launch ${scan.name}`,
            ...(scan.store === "steam" && scan.appid ? { steamAppId: scan.appid } : { exe: exe ? path.join(scan.path, exe) : "" }),
            process: exe ? path.basename(exe).replace(/\.exe$/i, "") : "", bridgePort: cfg<number>("bridge.port", 7878), killOnStop: true };
        }
        return config;
      },
    }),
    vscode.debug.registerDebugConfigurationProvider("ump-game", {
      provideDebugConfigurations() {
        return [...s.st.scans.values()].map((scan) => {
          const exe = Object.keys(scan.executables ?? {})[0];
          return { type: "ump-game", request: "launch", name: `Launch ${scan.name} (ump)`,
            ...(scan.store === "steam" && scan.appid ? { steamAppId: scan.appid } : { exe: exe ? path.join(scan.path, exe) : "" }),
            process: exe ? path.basename(exe).replace(/\.exe$/i, "") : "", logFile: "", bridgePort: cfg<number>("bridge.port", 7878), killOnStop: true };
        });
      },
    }, vscode.DebugConfigurationProviderTriggerKind.Dynamic),
  );
}
