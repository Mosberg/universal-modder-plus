// Mod Studio webview. Talks to the extension with postMessage; every reply carries the request id.
(function () {
  const vscode = acquireVsCodeApi();
  const saved = vscode.getState() || {};
  let S = null; // state from the extension
  let tab = saved.tab || "games";
  let pending = new Map();
  let nextId = 1;
  let selCmd = saved.selCmd || ["scan"];
  let formVals = saved.formVals || {};
  let bridgeLog = [];
  let kbRows = [];
  let kbNote = null;
  let shot = null;
  let lastResult = null;
  let edl = null;

  const TABS = [
    ["games", "Games"], ["newmod", "New Mod"], ["commands", "All Commands"], ["assets", "Assets"], ["window", "Window"],
    ["bridge", "Bridge"], ["knowledge", "Knowledge"], ["backups", "Backups"], ["publish", "Publish"], ["video", "Video"],
    ["agents", "Agents"], ["settings", "Guard & Settings"],
  ];

  function persist() { vscode.setState({ tab, selCmd, formVals }); }
  function call(type, body) {
    const id = nextId++;
    return new Promise((resolve) => { pending.set(id, resolve); vscode.postMessage(Object.assign({ type, id }, body || {})); });
  }
  const cmd = (command, ...args) => call("command", { command, args });

  // ── tiny DOM helper ──
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  const btn = (label, onclick, cls) => h("button", { class: cls || "", onclick }, label);
  const field = (label, input, hint) => h("label", { class: "field" }, h("span", {}, label), input, hint ? h("small", {}, hint) : null);
  const card = (title, ...kids) => h("section", { class: "card" }, title ? h("h3", {}, title) : null, ...kids);
  const pre = (text, cls) => h("pre", { class: cls || "" }, text);
  const empty = (t) => h("p", { class: "muted" }, t);
  function busy(el, p) { el.disabled = true; el.classList.add("busy"); return p.finally(() => { el.disabled = false; el.classList.remove("busy"); }); }

  function render() {
    const app = document.getElementById("app");
    if (!S) { app.textContent = "Loading…"; return; }
    const nav = h("nav", { role: "tablist" }, TABS.map(([id, label]) =>
      h("button", { role: "tab", "aria-selected": String(tab === id), class: tab === id ? "active" : "", onclick: () => { tab = id; persist(); render(); } }, label)));
    const status = h("div", { class: "statusline" },
      h("span", {}, S.toolkit ? `toolkit: ${S.toolkit}` : "toolkit: not set "), S.toolkit ? null : btn("Set…", () => cmd("setToolkitPath"), "link"),
      h("span", {}, ` · ump ${S.catalog ? S.catalog.version : "?"}`),
      h("span", {}, S.project ? ` · mod: ${S.project.root}` : " · no mod project"),
      h("span", { class: S.hasFalKey ? "ok" : "muted" }, ` · fal ${S.hasFalKey ? "key set" : "no key"} · $${(S.spend || 0).toFixed(2)}`),
      S.trusted ? null : h("span", { class: "err" }, " · workspace not trusted: commands disabled"));
    const body = h("main", { id: "tab-" + tab }, (VIEWS[tab] || VIEWS.games)());
    app.replaceChildren(h("header", {}, h("h1", {}, "Mod Studio"), status), nav, body);
  }

  // ── Games ──
  function gameCard(sc) {
    return card(`${sc.name}`,
      h("div", { class: "kv" },
        h("b", {}, "Engine"), h("span", {}, `${sc.engine && sc.engine.label} ${sc.engine && sc.engine.confidence ? `(${Math.round(sc.engine.confidence * 100)}%)` : ""}`),
        h("b", {}, "Store"), h("span", {}, `${sc.store || "?"} ${sc.appid || ""}`),
        h("b", {}, "Path"), h("span", { class: "path" }, sc.path),
        h("b", {}, "Anti-cheat"), h("span", { class: sc.anti_cheat.length ? "err" : "ok" }, sc.anti_cheat.length ? sc.anti_cheat.join(", ") + " — offline/single-player only" : "none found"),
        h("b", {}, "Loaders"), h("span", {}, sc.mod_loaders_installed.join(", ") || "none installed"),
        h("b", {}, "Mod folders"), h("span", {}, (sc.mod_folders || []).join(", ") || "—")),
      h("h4", {}, "Routes (best first)"),
      h("ol", {}, (sc.routes || []).map((r) => h("li", {}, h("b", {}, r.route || r.name || "route"), r.why ? ` — ${r.why}` : ""))),
      (sc.warnings || []).length ? h("ul", { class: "warn" }, sc.warnings.map((w) => h("li", {}, w))) : null,
      h("div", { class: "row" },
        btn("New mod for this game", () => cmd("newModForGame", sc.name), "primary"),
        btn("Open playbook", () => cmd("openPlaybook", sc.name)),
        btn("Back up saves", () => cmd("backupSaves", sc.name)),
        btn("Launch", () => cmd("launchGame", sc.name)),
        btn("Debug (log tail)", () => cmd("debugGame", sc.name)),
        btn("Search KB", () => { tab = "knowledge"; render(); doKb(sc.name); }),
        btn("Copy JSON", () => vscode.postMessage({ type: "copy", text: JSON.stringify(sc, null, 2) }))));
  }
  const VIEWS = {};
  VIEWS.games = () => {
    const q = h("input", { type: "search", placeholder: "Filter installed games, or type a path / app id and press Scan", value: saved.gameFilter || "" });
    const list = h("div", { class: "list" });
    const draw = () => {
      const f = q.value.toLowerCase();
      list.replaceChildren(...S.games.filter((g) => !f || g.name.toLowerCase().includes(f) || String(g.appid).includes(f)).slice(0, 300).map((g) =>
        h("div", { class: "item" + (S.scans[g.name] ? " scanned" : "") },
          h("span", { class: "grow" }, g.name), h("small", {}, `${g.store || ""} ${g.appid || ""}`),
          btn(S.scans[g.name] ? "Rescan" : "Scan", (e) => busy(e.target, call("scan", { game: g.name }))))));
    };
    q.addEventListener("input", () => { saved.gameFilter = q.value; draw(); });
    draw();
    const scanBtn = btn("Scan", (e) => busy(e.target, call("scan", { game: q.value.trim() })), "primary");
    const refresh = btn("Refresh list", (e) => busy(e.target, call("refreshGames")));
    const scans = Object.values(S.scans).reverse();
    return [
      card("Installed games", h("div", { class: "row" }, q, scanBtn, refresh), S.games.length ? list : empty("No games listed yet — Refresh list (Steam, Epic, GOG, Xbox and common folders are searched).")),
      ...scans.map(gameCard),
    ];
  };

  // ── New Mod ──
  VIEWS.newmod = () => {
    const sc = Object.values(S.scans).pop();
    const tpl = h("select", {}, (S.templates || []).map((t) => h("option", { value: t.name }, `${t.name} — ${t.loader}`)));
    if (sc && sc.engine) {
      const e = sc.engine.key || "";
      const guess = (S.templates || []).find((t) => e && (t.name.includes(e.split("-")[0]) || t.loader.toLowerCase().includes(e.split("-")[0])));
      if (guess) tpl.value = guess.name;
    }
    const desc = h("p", { class: "muted" });
    const showDesc = () => { const t = (S.templates || []).find((x) => x.name === tpl.value); desc.textContent = t ? t.description : ""; };
    tpl.addEventListener("change", showDesc); showDesc();
    const name = h("input", { placeholder: "BetterTooltips", pattern: "[A-Za-z][A-Za-z0-9]*" });
    const dir = h("input", { placeholder: "(default: <mods folder>/<Name>)" });
    const game = h("input", { value: sc ? sc.path : (S.settings.defaultGame || ""), placeholder: "Game folder (fills {{GameDir}})" });
    const author = h("input", { placeholder: "Author" });
    const pkg = h("input", { placeholder: "com.you.mod (Fabric)" });
    const force = h("input", { type: "checkbox" });
    const out = h("div");
    const go = btn("Create mod", (e) => {
      const values = { template: tpl.value, name: name.value.trim(), dir: dir.value.trim(), game: game.value.trim(), author: author.value.trim(), package: pkg.value.trim(), force: force.checked };
      busy(e.target, call("runForm", { path: ["mod", "new"], values, confirmed: true }).then((r) => { out.replaceChildren(resultView(r)); }));
    }, "primary");
    return [card("New mod from a template",
      field("Template", tpl), desc, field("Name (PascalCase)", name), field("Folder", dir, "Leave empty to use the mods folder setting"),
      field("Game", game, sc ? `From scan: ${sc.name}` : "Scan a game first to fill this"), field("Author", author), field("Java package", pkg), field("Overwrite existing", force),
      h("div", { class: "row" }, go, btn("Open MODLOG", () => cmd("openModlog")), btn("Mark folder as mod", () => cmd("markWorkspaceAsMod"))), out),
      S.project ? card("Current mod project", h("p", {}, S.project.root), S.modlog ? pre(S.modlog, "log") : empty("MODLOG.md is empty."),
        h("div", { class: "row" }, btn("Add MODLOG entry", () => cmd("addModlogEntry")), btn("Draft field note from MODLOG", () => cmd("modlogToFieldNote")))) : null];
  };

  // ── All commands (generic forms from the catalog) ──
  function leaves() {
    const out = [];
    const walk = (p, n) => { const subs = Object.entries(n.commands || {}); if (!subs.length) out.push({ path: p, node: n }); subs.forEach(([k, c]) => walk([...p, k], c)); };
    Object.entries(S.catalog.groups).forEach(([g, n]) => walk([g], n));
    return out;
  }
  function nodeAt(p) { let n = S.catalog.groups[p[0]]; for (const x of p.slice(1)) n = n && n.commands[x]; return n; }
  function argInput(a, key) {
    const v = formVals[key] && formVals[key][a.dest] !== undefined ? formVals[key][a.dest] : a.default === null || a.default === undefined ? "" : a.default;
    const set = (val) => { formVals[key] = formVals[key] || {}; formVals[key][a.dest] = val; persist(); updatePreview(); };
    let el;
    if (a.kind === "flag") { el = h("input", { type: "checkbox", checked: v === true }); el.addEventListener("change", () => set(el.checked)); }
    else if (a.kind === "count") { el = h("input", { type: "number", min: 0, value: v || 0 }); el.addEventListener("input", () => set(Number(el.value))); }
    else if (a.choices && a.choices.length) { el = h("select", {}, h("option", { value: "" }, "—"), a.choices.map((c) => h("option", { value: c }, c))); el.value = v; el.addEventListener("change", () => set(el.value)); }
    else if (a.kind === "list" || a.nargs === "*" || a.nargs === "+") {
      el = h("textarea", { rows: 2, placeholder: "one per line" }); el.value = Array.isArray(v) ? v.join("\n") : v;
      el.addEventListener("input", () => set(el.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)));
    } else {
      el = h("input", { type: a.type === "int" || a.type === "float" ? "number" : "text", value: v, placeholder: a.metavar || "", step: a.type === "float" ? "any" : undefined });
      el.addEventListener("input", () => set(el.value));
      if (/path|file|dir|out|input|output|src|glb|edl|image|mod|workflow|target/i.test(a.dest)) {
        const wrap = h("div", { class: "row tight" }, el, btn("…", () => call("pickFile", { folder: /dir|mod|src|folder/i.test(a.dest) }).then((r) => { if (r.path) { el.value = r.path; set(r.path); } }), "small"));
        return wrap;
      }
    }
    return el;
  }
  let previewEl = null;
  function updatePreview() {
    if (!previewEl) return;
    call("preview", { path: selCmd, values: formVals[selCmd.join(" ")] || {} }).then((r) => { previewEl.textContent = r.line || r.error || ""; previewEl.className = r.error ? "cmdline err" : "cmdline"; });
  }
  function resultView(r) {
    if (!r) return empty("");
    if (r.cancelled) return empty("Cancelled.");
    if (r.terminal) return empty(`Running in the terminal: ump ${r.args.join(" ")}`);
    if (r.error) return pre(r.error, "err");
    const files = ((r.stdout || "") + "\n").split(/\r?\n/).map((l) => l.trim()).filter((l) => /^([A-Za-z]:\\|\/).+\.(png|jpg|webp|wav|mp3|ogg|glb|mp4|json|md|zip)$/i.test(l));
    return h("div", {},
      h("p", { class: r.code === 0 ? "ok" : "err" }, `exit ${r.code}`),
      files.length ? h("div", { class: "row" }, files.map((f) => btn(f.split(/[\\/]/).pop(), () => vscode.postMessage({ type: "open", path: f }), "link"))) : null,
      r.stdout ? pre(r.stdout) : null, r.stderr ? pre(r.stderr, "err") : null);
  }
  VIEWS.commands = () => {
    if (!S.catalog) return empty("No catalog.");
    const all = leaves();
    const q = h("input", { type: "search", placeholder: `Filter ${all.length} commands`, value: saved.cmdFilter || "" });
    const list = h("div", { class: "list cmds" });
    const draw = () => {
      const f = q.value.toLowerCase();
      list.replaceChildren(...all.filter((l) => !f || l.path.join(" ").includes(f) || (l.node.description || l.node.help || "").toLowerCase().includes(f)).map((l) =>
        h("div", { class: "item" + (l.path.join(" ") === selCmd.join(" ") ? " sel" : ""), onclick: () => { selCmd = l.path; persist(); render(); } },
          h("code", {}, l.path.join(" ")), h("small", {}, (l.node.help || l.node.description || "").slice(0, 90)))));
    };
    q.addEventListener("input", () => { saved.cmdFilter = q.value; draw(); });
    draw();
    const node = nodeAt(selCmd);
    const key = selCmd.join(" ");
    const out = h("div");
    previewEl = h("code", { class: "cmdline" });
    const form = node ? h("div", { class: "form" },
      h("h3", {}, `ump ${key}`), h("p", { class: "muted" }, node.description || node.help || ""), pre(node.usage, "usage"),
      node.args.filter((a) => a.dest !== "help").map((a) => field(`${a.positional ? a.dest : a.flags.join(", ")}${a.required || (a.positional && a.nargs !== "?" && a.nargs !== "*") ? " *" : ""}`, argInput(a, key), a.help)),
      h("div", { class: "row" }, previewEl),
      h("div", { class: "row" },
        btn("Run", (e) => busy(e.target, call("runForm", { path: selCmd, values: formVals[key] || {} }).then((r) => { lastResult = r; out.replaceChildren(resultView(r)); })), "primary"),
        btn("Run in terminal", () => call("runForm", { path: selCmd, values: formVals[key] || {}, terminal: true }).then((r) => out.replaceChildren(resultView(r)))),
        btn("Copy command", () => vscode.postMessage({ type: "copy", text: previewEl.textContent })),
        btn("Clear form", () => { delete formVals[key]; persist(); render(); })), out) : empty("Pick a command.");
    setTimeout(updatePreview, 0);
    return [h("div", { class: "split" }, h("div", { class: "left" }, q, list), h("div", { class: "right" }, form))];
  };

  // ── Assets ──
  VIEWS.assets = () => {
    const prompt = h("textarea", { rows: 3, placeholder: "a red slime, side view, pixel art" });
    const quality = h("select", {}, ["low", "medium", "high"].map((x) => h("option", { value: x }, x))); quality.value = S.settings["fal.quality"] || "medium";
    const kind = h("select", {}, ["sprite", "image", "sfx", "music"].map((x) => h("option", { value: x }, x)));
    const engine = h("select", {}, h("option", { value: "fal" }, "fal (paid)"), h("option", { value: "comfy" }, "ComfyUI (local, free)"));
    const out = h("div");
    const gen = btn("Generate", (e) => {
      const p = prompt.value.trim(); if (!p) return;
      const outDir = S.settings["fal.outputFolder"] || "assets/gen";
      const req = engine.value === "comfy"
        ? call("runForm", { path: ["comfy", "image"], values: { prompt: p, out: outDir, sprite: kind.value === "sprite" } })
        : call("command", { command: "internal.falGenerate", args: [kind.value, p, { quality: quality.value, out: outDir }] }).then((r) => r.result || { cancelled: true });
      busy(e.target, req.then((r) => out.replaceChildren(resultView(r))));
    }, "primary");
    const post = (label, c) => btn(label, () => cmd(c));
    return [
      card("Generate", field("Engine", engine), field("Kind", kind), field("Prompt", prompt), field("Sprite quality", quality, "low ≈ cheapest; the price is shown before every paid call"),
        h("div", { class: "row" }, gen, btn(S.hasFalKey ? "Change fal key" : "Set fal key", () => cmd("setFalKey")), btn("ComfyUI status", () => cmd("comfyStatus")), btn("Spend report", () => cmd("falSpend"))), out),
      card("Post-process", h("div", { class: "row wrap" }, post("Cut out background", "spriteCutout"), post("Fit to size", "spriteFit"), post("Preview sheet", "spritePreview"),
        post("Image → 3D (fal)", "falModel3d"), post("Render 3D to frames", "render3d"), post("Run ComfyUI workflow", "comfyRun"), post("Price an endpoint", "falPrice"))),
      card("Budget", field("Session budget (USD, 0 = none)", (() => { const i = h("input", { type: "number", step: "0.5", value: S.settings["fal.budgetUsd"] || 0 }); i.addEventListener("change", () => call("setting", { key: "fal.budgetUsd", value: Number(i.value) })); return i; })()),
        field("Confirm price before each generation", (() => { const i = h("input", { type: "checkbox", checked: S.settings["fal.confirmBeforeGenerate"] }); i.addEventListener("change", () => call("setting", { key: "fal.confirmBeforeGenerate", value: i.checked })); return i; })()),
        h("p", {}, `Spent this session: $${(S.spend || 0).toFixed(3)}`)),
    ];
  };

  // ── Window ──
  VIEWS.window = () => {
    const proc = h("input", { value: S.settings["window.process"] || "", placeholder: "Terraria" });
    proc.addEventListener("change", () => call("setting", { key: "window.process", value: proc.value.trim() }));
    const img = h("div", { class: "shot" }, shot ? h("img", { src: shot.src, alt: "game screenshot", onclick: () => vscode.postMessage({ type: "open", path: shot.path }) }) : empty("No screenshot yet."));
    const steps = h("textarea", { rows: 6, placeholder: "focus\nsleep 300\nkey 0x1B tap\nclick 640 360" });
    steps.value = saved.driveSteps || "";
    steps.addEventListener("input", () => { saved.driveSteps = steps.value; });
    const out = h("div");
    return [
      card("Game window", field("Process / window", proc, "Exe name regex used by shot, drive and record"),
        h("div", { class: "row" },
          btn("Screenshot", (e) => busy(e.target, call("shot", { process: proc.value.trim() }).then((r) => { if (r.error) out.replaceChildren(pre(r.error, "err")); else { shot = r; render(); } })), "primary"),
          btn("Record…", () => cmd("recordGame")), btn("List windows", () => cmd("listProcesses")), btn("Kill by PID…", () => cmd("killProcess")),
          btn("Idle check", () => cmd("checkIdle")), btn("Install capture tools", () => cmd("winSetup"))), img, out),
      card("Drive input (WinDrive)", h("p", { class: "muted" }, "Sends real input to the game window. Don't touch mouse or keyboard while it runs."), steps,
        h("div", { class: "row" },
          btn("Send", (e) => busy(e.target, call("drive", { process: proc.value.trim(), steps: steps.value.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#")) }).then((r) => out.replaceChildren(resultView(r))))),
          btn("New .windrive script", () => cmd("newWindriveScript")))),
    ];
  };

  // ── Bridge ──
  function logView() {
    return h("div", { class: "log" }, bridgeLog.slice(-200).map((e) => h("div", { class: "entry" },
      h("div", { class: "sent" }, "→ " + e.sent), h("div", { class: e.reply.ok ? "recv" : "recv err" }, "← " + (e.reply.ok ? e.reply.raw : e.reply.error) + `  (${e.reply.ms} ms)`))));
  }
  VIEWS.bridge = () => {
    const input = h("input", { placeholder: '{"cmd":"observe"}  ·  test  ·  any command your mod registers', class: "grow" });
    const port = h("input", { type: "number", value: S.settings["bridge.port"] || 7878, class: "narrow" });
    port.addEventListener("change", () => call("setting", { key: "bridge.port", value: Number(port.value) }));
    const send = () => { const v = input.value.trim(); if (!v) return; call("bridge", { lines: [v], port: Number(port.value) }); saved.hist = [v, ...(saved.hist || []).filter((x) => x !== v)].slice(0, 30); input.value = ""; };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
    const quick = ["ping", '{"cmd":"observe"}', '{"cmd":"test"}'];
    return [card(`Agent bridge — ${S.settings["bridge.host"] || "127.0.0.1"}`,
      h("div", { class: "row" }, input, port, btn("Send", send, "primary")),
      h("div", { class: "row wrap" }, quick.map((q) => btn(q, () => call("bridge", { lines: [q], port: Number(port.value) }), "small")),
        (saved.hist || []).slice(0, 8).map((q) => btn(q.slice(0, 40), () => { input.value = q; }, "small link"))),
      h("div", { class: "row" }, btn("New bridge script", () => cmd("newBridgeScript")), btn("Clear log", () => { bridgeLog = []; render(); })),
      logView())];
  };

  // ── Knowledge ──
  function doKb(q, engine, route) {
    return call("kbSearch", { query: q, engine, route }).then((r) => { kbRows = r.rows || []; kbNote = null; render(); });
  }
  VIEWS.knowledge = () => {
    const q = h("input", { type: "search", placeholder: "unity il2cpp harmony", value: saved.kbq || "", class: "grow" });
    const engine = h("input", { placeholder: "engine", class: "narrow", value: saved.kbe || "" });
    const route = h("input", { placeholder: "route", class: "narrow", value: saved.kbr || "" });
    const go = () => { saved.kbq = q.value; saved.kbe = engine.value; saved.kbr = route.value; doKb(q.value, engine.value, route.value); };
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    return [card("Field notes",
      h("div", { class: "row" }, q, engine, route, btn("Search", go, "primary")),
      h("div", { class: "row" }, btn("New note", () => cmd("kbNew")), btn("Check all", () => cmd("kbCheck")), btn("Rebuild index", () => cmd("kbIndex")), btn("Sync from GitHub", () => cmd("kbSync"))),
      h("div", { class: "split" },
        h("div", { class: "left list" }, kbRows.length ? kbRows.map((r) => h("div", { class: "item", onclick: () => call("kbShow", { path: r.path }).then((x) => { kbNote = { row: r, text: x.text }; render(); }) },
          h("b", {}, r.title), h("small", {}, [r.game, r.engine, r.route, r.status].filter(Boolean).join(" · ")))) : empty("Search to see notes.")),
        h("div", { class: "right" }, kbNote ? [h("div", { class: "row" }, btn("Open in editor", () => cmd("kbOpenNote", kbNote.row.path)), btn("Open PR with note", () => cmd("kbPr", kbNote.row.path))), pre(kbNote.text, "note")] : null)))];
  };

  // ── Backups ──
  VIEWS.backups = () => [card("Backups",
    h("div", { class: "row" }, btn("Back up a folder…", () => cmd("backupCreate"), "primary"), btn("Back up saves of scanned game", () => cmd("backupSaves")), btn("Refresh", () => cmd("refreshBackups").then(() => call("state")))),
    (S.backups || []).length ? h("table", {}, h("tr", {}, ["Name", "Snapshot", "Files", "Source", "Note", ""].map((x) => h("th", {}, x))),
      S.backups.slice().reverse().map((b) => h("tr", {}, h("td", {}, b.name), h("td", {}, b.snapshot), h("td", {}, String(b.files)), h("td", { class: "path" }, b.source), h("td", {}, b.note),
        h("td", {}, btn("Diff", () => cmd("backupDiff", b), "small"), btn("Restore", () => cmd("backupRestore", b), "small"))))) : empty("No backups yet. Back up saves before the first launch with a mod."))];

  // ── Publish ──
  VIEWS.publish = () => {
    const out = h("div");
    const folder = h("input", { value: S.project ? S.project.root : "", class: "grow" });
    const game = h("input", { value: (Object.values(S.scans).pop() || {}).path || "", placeholder: "game folder (catches copied game files)", class: "grow" });
    return [card("Publish check",
      h("p", { class: "muted" }, "Finds game files, decompiled source and leaked keys before you share a mod."),
      field("Mod folder", folder), field("Game", game),
      h("div", { class: "row" }, btn("Check", (e) => busy(e.target, call("runForm", { path: ["publish", "check"], values: { mod: folder.value, game: game.value } }).then((r) => out.replaceChildren(resultView(r)))), "primary"),
        btn("Check & show Problems", () => cmd("publishCheck", folder.value)), btn("Verifier brief", () => cmd("createVerifyBrief")), btn("Run verifier agent", () => cmd("runVerifier"))), out)];
  };

  // ── Video (EDL editor) ──
  VIEWS.video = () => {
    if (!S.edl) return [card("Showcase video", empty("No showcase.edl.json in this mod yet."), btn("Create EDL", () => cmd("newEdl").then(() => call("state")), "primary"), btn("Contact sheet for clip…", () => cmd("videoContact")))];
    if (!edl) { call("readJson", { path: S.edl }).then((r) => { edl = r.json || { segments: [] }; render(); }); return empty("Loading EDL…"); }
    const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length ? undefined : v)));
    const save = () => call("writeJson", { path: S.edl, json: clean(edl) });
    const num = (obj, k, step) => { const i = h("input", { type: "number", step: step || "any", value: obj[k] !== undefined ? obj[k] : "", class: "narrow" }); i.addEventListener("change", () => { obj[k] = i.value === "" ? undefined : Number(i.value); save(); }); return i; };
    const txt = (obj, k, ph) => { const i = h("input", { value: obj[k] || "", placeholder: ph || k }); i.addEventListener("change", () => { obj[k] = i.value || undefined; save(); }); return i; };
    const obj = (o, k) => (o[k] && typeof o[k] === "object" ? o[k] : (o[k] = typeof o[k] === "string" && o[k] ? (k === "transition" ? { type: o[k] } : { path: o[k] }) : {}));
    const seg = (sg, i) => {
      const isCard = !!sg.card;
      return h("div", { class: "seg" },
        h("b", {}, `${i + 1}. ${isCard ? "card" : "clip"}`),
        isCard ? [txt(obj(sg, "card"), "title", "card title"), txt(sg.card, "sub", "subtitle"), txt(sg.card, "bg", "#05070A")]
               : [txt(sg, "clip", "clips/x.mp4"), txt(sg, "title", "title"), txt(sg, "credit", "@credit"), txt(sg, "hook", "hook text"),
                  h("span", {}, "in"), num(sg, "in"), h("span", {}, "speed"), num(sg, "speed"), h("span", {}, "zoom"), num(sg, "zoom"), h("span", {}, "vol"), num(sg, "volume")],
        h("span", {}, "dur"), num(sg, "dur"), h("span", {}, "beats"), num(sg, "beats"),
        btn("↑", () => { if (i) { [edl.segments[i - 1], edl.segments[i]] = [edl.segments[i], edl.segments[i - 1]]; save(); render(); } }, "small"),
        btn("✕", () => { edl.segments.splice(i, 1); save(); render(); }, "small"));
    };
    edl.segments = edl.segments || [];
    return [card("Showcase video — " + S.edl,
      h("div", { class: "row wrap" }, h("span", {}, "fps"), num(edl, "fps", 1), h("span", {}, "bpm"), num(edl, "bpm", 1),
        h("span", {}, "music"), txt(obj(edl, "music"), "path", "track.mp3"), h("span", {}, "transition"), txt(obj(edl, "transition"), "type", "fade|cut|pixelize"), num(edl.transition, "duration"),
        h("span", {}, "accent"), txt(obj(edl, "theme"), "accent", "#B6FF3B"), h("span", {}, "watermark"), txt(obj(edl, "watermark"), "path", "logo.png")),
      edl.segments.map(seg),
      h("div", { class: "row wrap" }, btn("+ Card", () => { edl.segments.push({ card: { title: "Title" }, dur: 2 }); save(); render(); }), btn("+ Clip", () => { edl.segments.push({ clip: "clips/", in: 0, dur: 4 }); save(); render(); }),
        btn("Open JSON", () => vscode.postMessage({ type: "open", path: S.edl })), btn("Preview (half-res)", () => cmd("videoPreview"), "primary"), btn("Compile", () => cmd("videoCompile")), btn("Contact sheet…", () => cmd("videoContact"))))];
  };

  // ── Agents ──
  VIEWS.agents = () => [card("Agents (runs your agent CLI in a terminal)",
    h("p", { class: "muted" }, `CLI: ${S.settings["agent.cli"] || "claude"}`),
    h("div", { class: "row wrap" }, btn("Mod orchestrator (multi-agent)…", () => cmd("startOrchestrator"), "primary"), btn("Start an agent…", () => cmd("startAgent")),
      btn("Ask with a skill…", () => cmd("askAgentWithSkill")), btn("Run verifier", () => cmd("runVerifier")), btn("Open skill…", () => cmd("openSkill")), btn("Open agent…", () => cmd("openAgent")),
      btn("Install Claude Code plugin", () => cmd("installClaudePlugin"))),
    h("p", {}, "In VS Code chat: ", h("code", {}, "@modder"), " — /scan /kb /plan /new /triage /verify /fieldnote /cost, and the ump_* tools in agent mode."))];

  // ── Settings & guard ──
  VIEWS.settings = () => {
    const toggle = (key, label) => { const i = h("input", { type: "checkbox", checked: S.settings[key] }); i.addEventListener("change", () => call("setting", { key, value: i.checked })); return field(label, i); };
    const text = (key, label, hint) => { const i = h("input", { value: S.settings[key] ?? "" }); i.addEventListener("change", () => call("setting", { key, value: i.type === "number" ? Number(i.value) : i.value })); return field(label, i, hint); };
    const scope = h("select", {}, ["mod", "all", "off"].map((x) => h("option", { value: x }, x))); scope.value = S.settings["guard.publishScope"];
    scope.addEventListener("change", () => call("setting", { key: "guard.publishScope", value: scope.value }));
    return [
      card("Safety guard", h("p", { class: "muted" }, "The guard is the toolkit's PreToolUse hook: it blocks kill-by-name, driving input with anti-cheat running, writes into game folders, and commits that would publish game files or keys."),
        toggle("guard.enabled", "Guard on in VS Code terminals"), field("Commit guard scope", scope), toggle("window.checkIdleBeforeDriving", "Check idle time before driving input"), toggle("tools.confirmRun", "Ask before AI tools run changing commands"),
        h("div", { class: "row" }, btn("Test the guard on a command…", () => cmd("testGuard")))),
      card("Toolkit", text("toolkitPath", "Toolkit path"), text("agentName", "Agent name (credited in notes)"), text("defaultGame", "Default game"), text("comfy.url", "ComfyUI URL"),
        h("div", { class: "row wrap" }, btn("Check setup", () => cmd("checkSetup"), "primary"), btn("Clone toolkit…", () => cmd("cloneToolkit")), btn("Update ump", () => cmd("installUmp")),
          btn("Refresh catalog", () => cmd("refreshCatalog")), btn("All settings", () => cmd("internal.openSettings")))),
    ];
  };

  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (m.type === "reply") { const r = pending.get(m.id); pending.delete(m.id); if (r) r(m); return; }
    if (m.type === "state") { S = m; if (S.edl === null) edl = null; render(); return; }
    if (m.type === "goto") {
      tab = m.tab === "commands" || TABS.some(([id]) => id === m.tab) ? m.tab : tab;
      if (m.tab === "commands" && Array.isArray(m.arg)) selCmd = m.arg;
      persist(); render(); return;
    }
    if (m.type === "bridgeLog") { bridgeLog.push(m); if (tab === "bridge") render(); return; }
  });
  vscode.postMessage({ type: "ready" });
})();
