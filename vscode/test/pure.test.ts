// Unit tests for the VS Code-free modules. Samples are real `ump` output (ump 0.2.0).
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as net from "node:net";
import * as path from "node:path";
import { test } from "node:test";
import { buildArgs, Catalog, find, isMutating, leaves, prefersTerminal } from "../src/pure/catalog";
import { normalizeCommand, parseBridgeScript, sendLines } from "../src/pure/bridge";
import { frontMatter, parseBackupList, parseKbCheck, parsePs, parsePublishCheck, parseShotPaths, parseTemplates } from "../src/pure/parse";
import { cmdQuote, joinForShell, psQuote, shQuote } from "../src/pure/quote";
import { parseWindrive } from "../src/pure/windrive";

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "resources", "ump-catalog.json"), "utf8")) as Catalog;

test("catalog has every group and nested leaves", () => {
  const ls = leaves(catalog).map((l) => l.path.join(" "));
  for (const k of ["scan", "mod new", "fal sprite", "fal key set", "win shot", "kb search", "video compile", "publish check", "backup restore"]) assert.ok(ls.includes(k), k);
  assert.ok(ls.length >= 90);
});

test("buildArgs: positionals, flags, values, lists, required", () => {
  const node = find(catalog, ["mod", "new"])!;
  assert.deepEqual(buildArgs(["mod", "new"], node, { template: "bepinex5", name: "Foo", dir: "C:/mods/Foo", force: true, author: "" }),
    ["mod", "new", "--dir", "C:/mods/Foo", "--force", "bepinex5", "Foo"]);
  assert.throws(() => buildArgs(["mod", "new"], node, { template: "bepinex5" }), /name is required/);
  const drive = find(catalog, ["win", "drive"])!;
  const a = buildArgs(["win", "drive"], drive, { proc: "Terraria", commands: ["focus", "key 0x1B tap"] });
  assert.deepEqual(a, ["win", "drive", "--proc", "Terraria", "focus", "key 0x1B tap"]);
  const sprite = find(catalog, ["sprite", "fit"])!;
  assert.deepEqual(buildArgs(["sprite", "fit"], sprite, { input: "-a.png", output: "b.png", size: "32" }).slice(-3), ["--", "-a.png", "b.png"]);
});

test("mutating / terminal classification", () => {
  assert.equal(isMutating(["scan"]), false);
  assert.equal(isMutating(["kb", "search"]), false);
  assert.equal(isMutating(["fal", "sprite"]), true);
  assert.equal(isMutating(["win", "kill"]), true);
  assert.equal(prefersTerminal(["win", "record"]), true);
  assert.equal(prefersTerminal(["scan"]), false);
});

test("quoting", () => {
  assert.equal(shQuote("plain/path.txt"), "plain/path.txt");
  assert.equal(shQuote("it's"), `'it'\\''s'`);
  assert.equal(cmdQuote("C:\\Program Files\\x"), '"C:\\Program Files\\x"');
  assert.equal(cmdQuote('say "hi"'), '"say \\"hi\\""');
  assert.equal(cmdQuote("trailing\\ dir\\"), '"trailing\\ dir\\\\"');
  assert.equal(cmdQuote("100% done"), '"100"^%" done"');
  assert.equal(psQuote("it's"), "'it''s'");
  assert.equal(joinForShell(["ump", "scan", "Halo: MCC"], "pwsh"), "& 'ump' 'scan' 'Halo: MCC'");
});

test("parse real ump output", () => {
  const tpl = parseTemplates("bepinex5         BepInEx 5 plugin for a Unity Mono game (Managed/Assembly-CSharp.dll, no GameAssembly.dll)  [BepInEx 5.4.x]\nfabric           Fabric mod for Minecraft Java (Gradle + Loom), with an agent bridge on the server tick  [Fabric Loader + Fabric API]\n");
  assert.deepEqual(tpl.map((t) => [t.name, t.loader]), [["bepinex5", "BepInEx 5.4.x"], ["fabric", "Fabric Loader + Fabric API"]]);
  const bk = parseBackupList("saves                        20261201-002941.zip      1 files  /tmp/umt/saves  first try\nTerraria-saves               20261201-010000.zip     12 files  C:\\Users\\me\\Documents\\My Games\\Terraria\n");
  assert.deepEqual(bk[0], { name: "saves", snapshot: "20261201-002941.zip", files: 1, source: "/tmp/umt/saves", note: "first try" });
  assert.equal(bk[1].source, "C:\\Users\\me\\Documents\\My Games\\Terraria");
  assert.equal(bk[1].note, "");
  const pc = parsePublishCheck("FAIL  Anthropic key in cfg.txt\nWARN  no README (install steps, requirements, credits)\nFAIL: 3 files, 1 failures, 1 warnings\n");
  assert.equal(pc.summary, "FAIL: 3 files, 1 failures, 1 warnings");
  assert.deepEqual(pc.findings.map((f) => [f.severity, f.file]), [["error", "cfg.txt"], ["warning", undefined]]);
  assert.deepEqual(parseKbCheck("FAIL knowledge/games/x/y.md: status 'done' not one of: idea\nPASS: 3 notes checked"), [{ severity: "error", file: "knowledge/games/x/y.md", message: "status 'done' not one of: idea" }]);
  assert.deepEqual(parsePs("  12345  Terraria                     Terraria: Dig Peon, Dig!\n    888  explorer                     \n"),
    [{ pid: 12345, name: "Terraria", title: "Terraria: Dig Peon, Dig!" }, { pid: 888, name: "explorer", title: "" }]);
  assert.deepEqual(parseShotPaths("shots/a.png\nshots/a.small.png\n"), ["shots/a.png", "shots/a.small.png"]);
  assert.deepEqual(frontMatter("---\ntitle: X\ntags: [a, b]\n---\nbody"), { title: "X", tags: ["a", "b"] });
});

test("windrive scripts", () => {
  const p = parseWindrive("# c\nproc Terraria\nfocus\nkey Esc\nhold W 500\nclick 10\nfly 1 2\n");
  assert.equal(p.proc, "Terraria");
  assert.deepEqual(p.steps.slice(0, 3), ["focus", "key 0x1B", "hold 0x57 500"]);
  assert.deepEqual(p.errors.map((e) => e.line), [6, 7]);
});

test("bridge commands and scripts", () => {
  assert.equal(normalizeCommand("observe"), '{"cmd":"observe"}');
  assert.equal(normalizeCommand("spawn id=3 name=Bob big=true"), '{"cmd":"spawn","id":3,"name":"Bob","big":true}');
  assert.throws(() => normalizeCommand("{bad"));
  const s = parseBridgeScript("# x\nping\nsleep 200\n{\"cmd\":\"test\"}\n{oops\n");
  assert.deepEqual(s.steps, [{ send: '{"cmd":"ping"}' }, { sleep: 200 }, { send: '{"cmd":"test"}' }]);
  assert.equal(s.errors[0].line, 5);
});

test("sendLines talks the AgentBridge line protocol", async () => {
  const srv = net.createServer((c) => {
    let buf = "";
    c.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        const cmd = JSON.parse(line).cmd;
        c.write(cmd === "ping" ? '{"ok":true,"pong":true}\n' : `{"ok":false,"error":"unknown cmd: ${cmd}"}\n`);
      }
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  const port = (srv.address() as net.AddressInfo).port;
  const replies = await sendLines("127.0.0.1", port, ['{"cmd":"ping"}', '{"cmd":"nope"}'], 2000);
  srv.close();
  assert.equal(replies.length, 2);
  assert.equal(replies[0].ok, true);
  assert.equal(replies[1].ok, false);
  assert.equal(replies[1].error, "unknown cmd: nope");
  await assert.rejects(sendLines("127.0.0.1", port, ["{}"], 500));
});
