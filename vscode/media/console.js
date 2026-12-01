// Bridge Console (panel view): a REPL for the running mod's agent bridge.
(function () {
  const vscode = acquireVsCodeApi();
  const st = vscode.getState() || { hist: [], log: [] };
  let id = 1; const pending = new Map();
  const call = (type, body) => new Promise((res) => { const i = id++; pending.set(i, res); vscode.postMessage(Object.assign({ type, id: i }, body)); });
  const app = document.getElementById("app");
  app.innerHTML = "";
  const log = document.createElement("div"); log.className = "log grow";
  const bar = document.createElement("div"); bar.className = "row";
  const input = document.createElement("input"); input.className = "grow"; input.placeholder = 'Bridge command: ping · {"cmd":"observe"} · test   (↑/↓ history)';
  input.setAttribute("aria-label", "Bridge command");
  const send = document.createElement("button"); send.textContent = "Send"; send.className = "primary";
  const clear = document.createElement("button"); clear.textContent = "Clear";
  bar.append(input, send, clear); app.append(log, bar);
  let hi = -1;
  function add(e) {
    const d = document.createElement("div"); d.className = "entry";
    const a = document.createElement("div"); a.className = "sent"; a.textContent = "→ " + e.sent;
    const b = document.createElement("div"); b.className = e.reply.ok ? "recv" : "recv err";
    let txt = e.reply.ok ? e.reply.raw : e.reply.error;
    try { if (e.reply.ok) txt = JSON.stringify(JSON.parse(e.reply.raw), null, 2); } catch (_) { /* not JSON */ }
    b.textContent = "← " + txt + `   (${e.reply.ms} ms)`;
    d.append(a, b); log.append(d); log.scrollTop = log.scrollHeight;
  }
  st.log.slice(-100).forEach(add);
  function go() {
    const v = input.value.trim(); if (!v) return;
    st.hist = [v, ...st.hist.filter((x) => x !== v)].slice(0, 50); hi = -1; input.value = "";
    vscode.setState(st);
    call("bridge", { lines: [v] });
  }
  send.onclick = go;
  clear.onclick = () => { log.innerHTML = ""; st.log = []; vscode.setState(st); };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") go();
    else if (e.key === "ArrowUp") { hi = Math.min(hi + 1, st.hist.length - 1); input.value = st.hist[hi] || ""; e.preventDefault(); }
    else if (e.key === "ArrowDown") { hi = Math.max(hi - 1, -1); input.value = hi < 0 ? "" : st.hist[hi]; e.preventDefault(); }
  });
  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (m.type === "reply") { const r = pending.get(m.id); pending.delete(m.id); if (r) r(m); }
    if (m.type === "bridgeLog") { add(m); st.log.push({ sent: m.sent, reply: m.reply }); st.log = st.log.slice(-200); vscode.setState(st); }
  });
})();
