// Client for a mod's agent bridge: JSON lines over TCP on 127.0.0.1 (see ump/templates/_shared/AgentBridge.cs).
import * as net from "net";

export interface BridgeReply { ok: boolean; raw: string; json?: unknown; error?: string; ms: number }

export function normalizeCommand(input: string): string {
  const t = input.trim();
  if (t.startsWith("{")) {
    JSON.parse(t); // throws on invalid JSON, before it reaches the game
    return t;
  }
  // shorthand: "observe" or "click id=3 name=Bob" -> {"cmd":"click","id":3,"name":"Bob"}
  const [cmd, ...kv] = t.split(/\s+/);
  const obj: Record<string, unknown> = { cmd };
  for (const pair of kv) {
    const i = pair.indexOf("=");
    if (i < 0) continue;
    const k = pair.slice(0, i), v = pair.slice(i + 1);
    obj[k] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v === "true" ? true : v === "false" ? false : v;
  }
  return JSON.stringify(obj);
}

/** Send lines over one connection, one reply per line. */
export function sendLines(host: string, port: number, lines: string[], timeoutMs = 10000): Promise<BridgeReply[]> {
  return new Promise((resolve, reject) => {
    const replies: BridgeReply[] = [];
    const sock = net.createConnection({ host, port });
    let buf = "";
    let i = 0;
    let started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > timeoutMs) { sock.destroy(); reject(new Error(`bridge timeout after ${timeoutMs} ms (line ${i + 1})`)); }
    }, 200);
    const next = () => {
      if (i >= lines.length) { clearInterval(timer); sock.end(); resolve(replies); return; }
      started = Date.now();
      sock.write(lines[i] + "\n");
    };
    sock.setEncoding("utf8");
    sock.on("connect", next);
    sock.on("data", (d: string) => {
      buf += d;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const raw = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        let json: unknown;
        try { json = JSON.parse(raw); } catch { json = undefined; }
        const ok = !!json && typeof json === "object" && (json as { ok?: unknown }).ok !== false;
        const error = json && typeof json === "object" ? (json as { error?: string }).error : undefined;
        replies.push({ ok, raw, json, error, ms: Date.now() - started });
        i++;
        next();
      }
    });
    sock.on("error", (e) => { clearInterval(timer); reject(new Error(`bridge ${host}:${port}: ${e.message}`)); });
    sock.on("close", () => { clearInterval(timer); if (i < lines.length) resolve(replies); });
  });
}

/** Parse a .umbridge script: JSON or shorthand per line; '#' comments; "sleep <ms>" waits client-side. */
export function parseBridgeScript(text: string): { steps: ({ send: string } | { sleep: number })[]; errors: { line: number; message: string }[] } {
  const steps: ({ send: string } | { sleep: number })[] = [];
  const errors: { line: number; message: string }[] = [];
  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    const sl = /^sleep\s+(\d+)$/.exec(line);
    if (sl) { steps.push({ sleep: Number(sl[1]) }); return; }
    try { steps.push({ send: normalizeCommand(line) }); }
    catch (e) { errors.push({ line: idx + 1, message: (e as Error).message }); }
  });
  return { steps, errors };
}
