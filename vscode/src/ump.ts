// Finds and runs the `ump` CLI: from a setting, a universal-modder-plus clone, WSL, or PATH.
import * as cp from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { Catalog } from "./pure/catalog";
import { joinForShell } from "./pure/quote";

export const FAL_SECRET = "universalModder.falKey";
const isWin = process.platform === "win32";

export interface RunResult { code: number; stdout: string; stderr: string; args: string[] }
export interface RunOptions { cwd?: string; token?: vscode.CancellationToken; quiet?: boolean; input?: string; env?: Record<string, string> }

export function cfg<T>(key: string, fallback?: T): T {
  return vscode.workspace.getConfiguration("universalModder").get<T>(key, fallback as T);
}

export class Ump {
  readonly output: vscode.LogOutputChannel;
  private lastArgs: { args: string[]; cwd?: string } | undefined;
  private falKey: string | undefined;
  private term: vscode.Terminal | undefined;
  readonly onDidRun = new vscode.EventEmitter<RunResult>();

  constructor(private readonly ctx: vscode.ExtensionContext) {
    this.output = vscode.window.createOutputChannel("Universal Modder Plus", { log: true });
    ctx.subscriptions.push(this.output, this.onDidRun);
    ctx.subscriptions.push(ctx.secrets.onDidChange((e) => { if (e.key === FAL_SECRET) void this.loadFalKey(); }));
    ctx.subscriptions.push(vscode.window.onDidCloseTerminal((t) => { if (t === this.term) this.term = undefined; }));
  }

  async loadFalKey(): Promise<string | undefined> {
    this.falKey = await this.ctx.secrets.get(FAL_SECRET);
    return this.falKey;
  }

  get hasFalKey(): boolean { return !!this.falKey || !!process.env.FAL_KEY; }
  get falKeyValue(): string | undefined { return this.falKey ?? process.env.FAL_KEY; }

  /** The universal-modder-plus clone: setting, else a workspace folder that is one (ump/cli.py + bin/ump). */
  toolkit(): string | undefined {
    const set = cfg<string>("toolkitPath", "");
    if (set && fs.existsSync(path.join(set, "ump", "cli.py"))) return set;
    for (const f of vscode.workspace.workspaceFolders ?? []) {
      const p = f.uri.fsPath;
      if (fs.existsSync(path.join(p, "ump", "cli.py")) && fs.existsSync(path.join(p, "bin"))) return p;
    }
    return set || undefined;
  }

  /** argv prefix that runs ump. */
  command(): string[] {
    const explicit = cfg<string>("umpPath", "");
    if (explicit) return [explicit];
    const distro = cfg<string>("wslDistro", "");
    if (isWin && distro) return ["wsl.exe", "-d", distro, "--", "ump"];
    const tk = this.toolkit();
    if (tk) {
      const bin = path.join(tk, "bin", isWin ? "ump.cmd" : "ump");
      if (fs.existsSync(bin)) return [bin];
    }
    return [isWin ? "ump.cmd" : "ump"];
  }

  env(extra?: Record<string, string>): Record<string, string> {
    const env: Record<string, string> = { ...(process.env as Record<string, string>) };
    const tk = this.toolkit();
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
    if (tk) env[pathKey] = path.join(tk, "bin") + path.delimiter + (env[pathKey] ?? "");
    if (this.falKey) env.FAL_KEY = this.falKey;
    env.COMFYUI_URL = cfg<string>("comfy.url", "http://127.0.0.1:8188");
    env.LM_STUDIO_BASE_URL = cfg<string>("lmStudio.url", "http://127.0.0.1:1234");
    env.LM_STUDIO_TIMEOUT = String(cfg<number>("lmStudio.timeout", 300));
    const lmModel = cfg<string>("lmStudio.model", "");
    const lmVlm = cfg<string>("lmStudio.vlmModel", "");
    const lmLedger = cfg<string>("lmStudio.ledger", "");
    if (lmModel) env.LM_STUDIO_MODEL = lmModel;
    if (lmVlm) env.LM_STUDIO_VLM_MODEL = lmVlm;
    if (lmLedger) env.UMP_OFFLOAD_LEDGER = lmLedger;
    const agent = cfg<string>("agentName", "");
    if (agent) env.UMP_AGENT = agent;
    if (!cfg<boolean>("guard.enabled", true)) env.UMP_GUARD = "off";
    env.UMP_PUBLISH_GUARD = cfg<string>("guard.publishScope", "mod");
    env.PYTHONUTF8 = "1";
    env.PYTHONIOENCODING = "utf-8";
    return { ...env, ...(extra ?? {}) };
  }

  defaultCwd(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  describe(args: string[]): string {
    return "ump " + joinForShell(args, "sh");
  }

  /** Run ump and collect output. Never throws for a non-zero exit; check `code`. */
  run(args: string[], opts: RunOptions = {}): Promise<RunResult> {
    if (!vscode.workspace.isTrusted) {
      return Promise.resolve({ code: 1, stdout: "", stderr: "This workspace isn't trusted: ump commands are disabled. Trust it to run them.", args });
    }
    this.lastArgs = { args, cwd: opts.cwd };
    const [exe, ...pre] = this.command();
    const argv = [...pre, ...args];
    const cwd = opts.cwd ?? this.defaultCwd();
    if (!opts.quiet) this.output.info(`$ ${this.describe(args)}${cwd ? `   (in ${cwd})` : ""}`);
    return new Promise((resolve) => {
      // .cmd shims need a shell on Windows; quote every argument for cmd.exe ourselves
      const useShell = isWin && /\.(cmd|bat)$/i.test(exe);
      const child = useShell
        ? cp.spawn(joinForShell([exe, ...argv], "cmd"), { cwd, env: this.env(opts.env), shell: true, windowsHide: true })
        : cp.spawn(exe, argv, { cwd, env: this.env(opts.env), windowsHide: true });
      let stdout = "", stderr = "";
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (d: string) => { stdout += d; if (!opts.quiet) this.output.append(d); });
      child.stderr?.on("data", (d: string) => { stderr += d; if (!opts.quiet) this.output.append(d); });
      if (opts.input !== undefined) { child.stdin?.write(opts.input); child.stdin?.end(); }
      const cancel = opts.token?.onCancellationRequested(() => child.kill());
      child.on("error", (e) => {
        cancel?.dispose();
        const msg = `could not start ump (${exe}): ${e.message}. Set universalModder.toolkitPath or universalModder.umpPath, or run "Install or Update the ump CLI".`;
        this.output.error(msg);
        const r = { code: 127, stdout, stderr: stderr + msg, args };
        this.onDidRun.fire(r);
        resolve(r);
      });
      child.on("close", (code) => {
        cancel?.dispose();
        const r = { code: code ?? 1, stdout, stderr, args };
        if (!opts.quiet) this.output.info(`exit ${r.code}`);
        const reveal = cfg<string>("output.reveal", "onError");
        if (!opts.quiet && (reveal === "always" || (reveal === "onError" && r.code !== 0))) this.output.show(true);
        this.onDidRun.fire(r);
        resolve(r);
      });
    });
  }

  async runJson<T>(args: string[], opts: RunOptions = {}): Promise<T | undefined> {
    const r = await this.run(args, { ...opts, quiet: opts.quiet ?? true });
    if (r.code !== 0) { this.output.warn(`${this.describe(args)} failed (${r.code}): ${r.stderr.trim()}`); return undefined; }
    try { return JSON.parse(r.stdout) as T; } catch { this.output.warn(`${this.describe(args)}: output wasn't JSON`); return undefined; }
  }

  /** Run with a progress notification; shows an error with "Show Output" on failure. */
  async runWithProgress(title: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
    const r = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title, cancellable: true },
      (_p, token) => this.run(args, { ...opts, token }),
    );
    if (r.code !== 0) {
      const pick = await vscode.window.showErrorMessage(`${title} failed: ${(r.stderr || r.stdout).trim().split(/\r?\n/).pop() ?? ""}`, "Show Output");
      if (pick) this.output.show();
    }
    return r;
  }

  rerunLast(): Promise<RunResult> | undefined {
    return this.lastArgs ? this.runWithProgress(this.describe(this.lastArgs.args), this.lastArgs.args, { cwd: this.lastArgs.cwd }) : undefined;
  }

  shellKind(): "sh" | "cmd" | "pwsh" {
    const sh = path.basename(vscode.env.shell || "").toLowerCase();
    if (sh.startsWith("pwsh") || sh.startsWith("powershell")) return "pwsh";
    if (sh === "cmd.exe" || sh === "cmd") return "cmd";
    return isWin && !sh ? "pwsh" : "sh";
  }

  terminal(): vscode.Terminal {
    if (!this.term || this.term.exitStatus) {
      this.term = vscode.window.createTerminal({ name: "ump", env: this.env(), cwd: this.defaultCwd(), iconPath: new vscode.ThemeIcon("game") });
    }
    return this.term;
  }

  /** Run ump (or any argv) in the shared terminal. */
  runInTerminal(args: string[], opts: { raw?: boolean; cwd?: string } = {}): void {
    if (!vscode.workspace.isTrusted) { void vscode.window.showWarningMessage("Trust this workspace to run ump commands."); return; }
    const t = this.terminal();
    const argv = opts.raw ? args : [...this.command(), ...args];
    const kind = this.shellKind();
    const line = (opts.cwd ? (kind === "cmd" ? `cd /d ${joinForShell([opts.cwd], "cmd")} && ` : `cd ${joinForShell([opts.cwd], kind)}; `) : "") + joinForShell(argv, kind);
    t.show();
    t.sendText(line, true);
  }

  /** Read the catalog from the toolkit's own argparse tree (python/ump_catalog.py), else the bundled one. */
  async loadCatalog(refresh: boolean): Promise<Catalog> {
    const bundled = JSON.parse(fs.readFileSync(this.ctx.asAbsolutePath("resources/ump-catalog.json"), "utf8")) as Catalog;
    const tk = this.toolkit();
    if (!refresh || !tk || !vscode.workspace.isTrusted) return bundled;
    const script = this.ctx.asAbsolutePath("python/ump_catalog.py");
    const setPy = cfg<string>("pythonPath", "");
    const candidates: string[][] = setPy ? [[setPy]] : isWin ? [["py", "-3"], ["python"], ["python3"]] : [["python3"], ["python"]];
    for (const c of candidates) {
      const got = await new Promise<Catalog | undefined>((resolve) => {
        cp.execFile(c[0], [...c.slice(1), script, tk], { env: this.env(), maxBuffer: 32 << 20, windowsHide: true }, (err, out) => {
          if (err) return resolve(undefined);
          try { resolve(JSON.parse(out) as Catalog); } catch { resolve(undefined); }
        });
      });
      if (got && Object.keys(got.groups).length) {
        this.output.info(`catalog: ${Object.keys(got.groups).length} groups from ${tk} (ump ${got.version})`);
        return got;
      }
    }
    this.output.warn("catalog: could not read it from the toolkit; using the bundled copy");
    return bundled;
  }
}

export function workspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}
