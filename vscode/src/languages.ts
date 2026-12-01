// Language features for WinDrive (.windrive) and agent-bridge (.umbridge / *.bridge.jsonl) scripts,
// field-note checks on save, and code lenses on MODLOG.md / EDL files. Also the `ump` task provider.
import * as path from "path";
import * as vscode from "vscode";
import { parseBridgeScript } from "./pure/bridge";
import { parseWindrive, VK, WINDRIVE_COMMANDS } from "./pure/windrive";
import { Services } from "./services";
import { cfg } from "./ump";

const BRIDGE_CMDS: Record<string, string> = {
  ping: 'Built in: is the bridge up? Replies {"ok":true,"pong":true}.',
  observe: "Template command: snapshot of the game state the mod exposes (scene, player…). Extend it in the mod.",
  test: "Template command: runs the mod's TestAction() so you can see the mod work.",
};
// Other commands are whatever the mod registers with AgentBridge.On("name", json => "{...}"); unknown ones reply {"ok":false,"error":"unknown cmd: …"}.

export function registerLanguages(s: Services): void {
  const { ctx } = s;
  const diags = vscode.languages.createDiagnosticCollection("ump-scripts");
  ctx.subscriptions.push(diags);

  const lint = (doc: vscode.TextDocument) => {
    if (doc.languageId === "windrive") {
      const prog = parseWindrive(doc.getText());
      diags.set(doc.uri, prog.errors.map((e) => new vscode.Diagnostic(doc.lineAt(Math.min(e.line - 1, doc.lineCount - 1)).range, e.message, vscode.DiagnosticSeverity.Error)));
    } else if (doc.languageId === "ump-bridge") {
      const prog = parseBridgeScript(doc.getText());
      diags.set(doc.uri, prog.errors.map((e) => new vscode.Diagnostic(doc.lineAt(Math.min(e.line - 1, doc.lineCount - 1)).range, e.message, vscode.DiagnosticSeverity.Error)));
    }
  };
  vscode.workspace.textDocuments.forEach(lint);
  ctx.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(lint),
    vscode.workspace.onDidChangeTextDocument((e) => lint(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diags.delete(d.uri)),
  );

  // WinDrive: completion of commands and VK names, hover docs
  ctx.subscriptions.push(vscode.languages.registerCompletionItemProvider("windrive", {
    provideCompletionItems(doc, pos) {
      const before = doc.lineAt(pos.line).text.slice(0, pos.character);
      if (/^\s*\w*$/.test(before)) {
        return [...Object.entries(WINDRIVE_COMMANDS).map(([k, v]) => {
          const it = new vscode.CompletionItem(k, vscode.CompletionItemKind.Function);
          it.detail = `${k} ${v.args}`; it.documentation = v.doc;
          return it;
        }), Object.assign(new vscode.CompletionItem("proc", vscode.CompletionItemKind.Keyword), { detail: "proc <exe regex>", documentation: "Target process for the script." })];
      }
      if (/^\s*(key|hold)\s+\S*$/.test(before)) {
        return Object.entries(VK).map(([k, v]) => {
          const it = new vscode.CompletionItem(`${v}`, vscode.CompletionItemKind.Constant);
          it.label = { label: v, description: k }; it.filterText = `${k} ${v}`; it.insertText = v;
          return it;
        });
      }
      if (/^\s*key\s+\S+\s+\w*$/.test(before)) return ["tap", "down", "up"].map((x) => new vscode.CompletionItem(x, vscode.CompletionItemKind.EnumMember));
      if (/^\s*scanmode\s+\w*$/.test(before)) return ["on", "off"].map((x) => new vscode.CompletionItem(x, vscode.CompletionItemKind.EnumMember));
      return [];
    },
  }, " "));
  ctx.subscriptions.push(vscode.languages.registerHoverProvider("windrive", {
    provideHover(doc, pos) {
      const w = doc.getWordRangeAtPosition(pos, /0x[0-9a-fA-F]+|\w+/);
      if (!w) return;
      const word = doc.getText(w);
      const c = WINDRIVE_COMMANDS[word];
      if (c) return new vscode.Hover(new vscode.MarkdownString(`**${word}** \`${c.args}\`\n\n${c.doc}`));
      const vk = Object.entries(VK).find(([, v]) => v.toLowerCase() === word.toLowerCase());
      if (vk) return new vscode.Hover(`Virtual key ${word} = ${vk[0]}`);
      return undefined;
    },
  }));

  // Bridge scripts: completion and hover
  ctx.subscriptions.push(vscode.languages.registerCompletionItemProvider("ump-bridge", {
    provideCompletionItems(doc, pos) {
      const before = doc.lineAt(pos.line).text.slice(0, pos.character);
      if (/"cmd"\s*:\s*"\w*$/.test(before) || /^\s*\w*$/.test(before)) {
        const items = Object.entries(BRIDGE_CMDS).map(([k, v]) => {
          const it = new vscode.CompletionItem(k, vscode.CompletionItemKind.Function);
          it.documentation = v;
          return it;
        });
        if (/^\s*\w*$/.test(before)) {
          const sleep = new vscode.CompletionItem("sleep", vscode.CompletionItemKind.Keyword);
          sleep.insertText = new vscode.SnippetString("sleep ${1:500}"); sleep.documentation = "Wait (ms) between commands.";
          const json = new vscode.CompletionItem("{\"cmd\":…}", vscode.CompletionItemKind.Snippet);
          json.insertText = new vscode.SnippetString('{"cmd":"${1|observe,test,ping|}"$0}');
          items.push(sleep, json);
        }
        return items;
      }
      return [];
    },
  }, "\""));
  ctx.subscriptions.push(vscode.languages.registerHoverProvider("ump-bridge", {
    provideHover(doc, pos) {
      const w = doc.getWordRangeAtPosition(pos);
      const word = w ? doc.getText(w) : "";
      return BRIDGE_CMDS[word] ? new vscode.Hover(`**${word}** — ${BRIDGE_CMDS[word]}`) : undefined;
    },
  }));

  // Code lenses: ▶ on bridge/windrive lines, actions on MODLOG.md and EDLs
  const lensEmitter = new vscode.EventEmitter<void>();
  ctx.subscriptions.push(lensEmitter, vscode.languages.registerCodeLensProvider(
    [{ language: "ump-bridge" }, { language: "windrive" }, { pattern: "**/MODLOG.md" }, { pattern: "**/*edl*.json" }, { pattern: "**/knowledge/**/*.md" }], {
      onDidChangeCodeLenses: lensEmitter.event,
      provideCodeLenses(doc) {
        const top = new vscode.Range(0, 0, 0, 0);
        const L = (title: string, command: string, args: unknown[] = []) => new vscode.CodeLens(top, { title, command: `universalModder.${command}`, arguments: args });
        if (doc.languageId === "ump-bridge") return [L("▶ Run script", "bridgeRunScript"), L("Ping", "bridgePing"), L("Observe", "bridgeObserve")];
        if (doc.languageId === "windrive") return [L("▶ Run script", "windriveRunScript"), L("Idle check", "checkIdle"), L("Screenshot", "screenshotGame")];
        const base = path.basename(doc.fileName);
        if (base === "MODLOG.md") return [L("Add entry", "addModlogEntry"), L("Draft field note", "modlogToFieldNote"), L("Publish check", "publishCheck"), L("Verifier brief", "createVerifyBrief")];
        if (/edl.*\.json$/i.test(base)) return [L("▶ Preview", "videoPreview", [doc.uri]), L("Compile", "videoCompile", [doc.uri]), L("Open in Studio", "openStudio", ["video"])];
        if (/[\\/]knowledge[\\/]/.test(doc.fileName)) return [L("Check note", "kbCheckCurrent", [doc.uri]), L("Open PR", "kbPr", [doc.uri])];
        return [];
      },
    }));

  // kb check on save for field notes
  ctx.subscriptions.push(vscode.workspace.onDidSaveTextDocument((doc) => {
    if (!cfg<boolean>("kb.checkOnSave", true) || doc.languageId !== "markdown") return;
    const tk = s.ump.toolkit();
    if (tk && doc.uri.fsPath.startsWith(path.join(tk, "knowledge"))) void s.kbCheck([doc.uri.fsPath]);
  }));

  // MODLOG.md / .ump-mod changes → re-detect the project
  const w = vscode.workspace.createFileSystemWatcher("**/{MODLOG.md,.ump-mod}");
  const re = () => { void s.st.detectProject().then(() => s.trees.project.refresh()); };
  ctx.subscriptions.push(w, w.onDidChange(re), w.onDidCreate(re), w.onDidDelete(re));
  ctx.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => void s.st.detectProject()));
}

/** `ump` tasks: type "ump" with args; plus detected publish check / kb check / video compile tasks. */
export function registerTasks(s: Services): void {
  const mk = (def: vscode.TaskDefinition, scope: vscode.TaskScope | vscode.WorkspaceFolder = vscode.TaskScope.Workspace): vscode.Task => {
    const args = def.args as string[];
    const [exe, ...pre] = s.ump.command();
    const exec = new vscode.ProcessExecution(exe, [...pre, ...args], { env: s.ump.env(), cwd: (def.cwd as string) || s.modRoot() });
    const matchers = args[0] === "publish" ? ["$ump-publish"] : args[0] === "kb" && args[1] === "check" ? ["$ump-kb-check"] : [];
    const t = new vscode.Task(def, scope, (def.label as string) || `ump ${args.join(" ")}`, "ump", exec, matchers);
    if (args[0] === "video" || args[0] === "render3d") t.group = vscode.TaskGroup.Build;
    if (args[0] === "publish") t.group = vscode.TaskGroup.Test;
    return t;
  };
  s.ctx.subscriptions.push(vscode.tasks.registerTaskProvider("ump", {
    provideTasks() {
      const out: vscode.Task[] = [];
      const root = s.modRoot();
      if (root) {
        out.push(mk({ type: "ump", args: ["publish", "check", root], label: "publish check" }));
        out.push(mk({ type: "ump", args: ["video", "compile", "showcase.edl.json", "showcase.mp4"], label: "compile showcase video", cwd: root }));
      }
      if (s.ump.toolkit()) out.push(mk({ type: "ump", args: ["kb", "check"], label: "kb check", cwd: s.ump.toolkit() }));
      const p = cfg<string>("window.process", "");
      if (p) out.push(mk({ type: "ump", args: ["win", "shot", path.join(s.inMod(cfg<string>("window.screenshotFolder", "shots")), "shot.png"), "--exe", p], label: `screenshot ${p}` }));
      return out;
    },
    resolveTask(t) {
      const def = t.definition;
      return Array.isArray(def.args) ? mk(def, t.scope ?? vscode.TaskScope.Workspace) : undefined;
    },
  }));
}
