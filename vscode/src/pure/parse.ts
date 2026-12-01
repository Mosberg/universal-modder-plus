// Parsers for ump's text output.

export interface Finding {
  severity: "error" | "warning";
  message: string;
  file?: string;
}

/** `ump publish check` lines: "FAIL  <what>: <file>" / "WARN  <what> in <file> (...)". */
export function parsePublishCheck(text: string): { findings: Finding[]; summary: string } {
  const findings: Finding[] = [];
  let summary = "";
  for (const line of text.split(/\r?\n/)) {
    const m = /^(FAIL|WARN)\s{2}(.*)$/.exec(line);
    if (m) {
      const body = m[2];
      const f = /^(.*?)(?::\s| in )([^\s(]+)/.exec(body);
      findings.push({ severity: m[1] === "FAIL" ? "error" : "warning", message: body, file: f ? f[2] : undefined });
    } else if (/^(PASS|WARN|FAIL): /.test(line)) {
      summary = line;
    }
  }
  return { findings, summary };
}

/** `ump kb check` lines: "FAIL <path>: <message>". */
export function parseKbCheck(text: string): Finding[] {
  const out: Finding[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^FAIL (.+?\.md): (.*)$/.exec(line);
    if (m) out.push({ severity: "error", file: m[1], message: m[2] });
  }
  return out;
}

export interface BackupRow { name: string; snapshot: string; files: number; source: string; note: string }

/** `ump backup list` rows: "<name padded 28> <zip>  <n> files  <source>  <note>". */
export function parseBackupList(text: string): BackupRow[] {
  const rows: BackupRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\S+)\s+(\S+\.zip)\s+(\d+) files\s{2}(.*?)(?:\s{2}(.*))?$/.exec(line);
    if (m) rows.push({ name: m[1], snapshot: m[2], files: Number(m[3]), source: m[4].trim(), note: (m[5] ?? "").trim() });
  }
  return rows;
}

export interface ProcRow { pid: number; name: string; title: string }

/** `ump win ps` rows: "<pid right-aligned 7>  <name padded 28> <title>". */
export function parsePs(text: string): ProcRow[] {
  const rows: ProcRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s{2}(\S.{0,27}?)\s+(.*)$/.exec(line);
    if (m) rows.push({ pid: Number(m[1]), name: m[2].trim(), title: m[3].trim() });
  }
  return rows;
}

export interface TemplateRow { name: string; description: string; loader: string }

/** `ump mod templates` rows: "<name padded 16> <description>  [<loader>]". */
export function parseTemplates(text: string): TemplateRow[] {
  const rows: TemplateRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\S+)\s+(.*?)\s{2}\[(.*)\]\s*$/.exec(line);
    if (m) rows.push({ name: m[1], description: m[2], loader: m[3] });
  }
  return rows;
}

/** Paths printed by `ump win shot` (one per line; the scaled copy last). */
export function parseShotPaths(text: string): string[] {
  return text.split(/\r?\n/).map((s) => s.trim()).filter((s) => /\.(png|jpe?g|bmp)$/i.test(s))
    .flatMap((s) => s.split(/\s+/).filter((p) => /\.(png|jpe?g|bmp)$/i.test(p)));
}

/** Front matter of a field note (flat key: value, plus [list] values). */
export function frontMatter(md: string): Record<string, string | string[]> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  const out: Record<string, string | string[]> = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_]+):\s*(.*?)\s*(#.*)?$/.exec(line);
    if (!kv) continue;
    const v = kv[2];
    if (v.startsWith("[") && v.endsWith("]")) {
      out[kv[1]] = v.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    } else {
      out[kv[1]] = v.replace(/^["']|["']$/g, "");
    }
  }
  return out;
}
