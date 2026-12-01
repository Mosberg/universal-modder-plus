// Quoting for the rare cases a command line must be a single string (terminals, cmd.exe for .cmd shims).

/** POSIX shell single-quote. */
export function shQuote(s: string): string {
  if (s === "") return "''";
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

/** cmd.exe-safe quoting for one argument (CommandLineToArgvW rules + cmd metacharacters). */
export function cmdQuote(s: string): string {
  if (s === "") return '""';
  if (!/[\s"&|<>^%!(),;=]/.test(s)) return s;
  let out = '"';
  let bs = 0;
  for (const ch of s) {
    if (ch === "\\") { bs++; continue; }
    if (ch === '"') { out += "\\".repeat(bs * 2 + 1) + '"'; bs = 0; continue; }
    out += "\\".repeat(bs) + ch;
    bs = 0;
  }
  out += "\\".repeat(bs * 2) + '"';
  // cmd.exe expands %VAR% even inside quotes and ^ only escapes outside them: close the quote, ^%, reopen.
  // CommandLineToArgvW then glues the pieces back into one argument.
  return out.replace(/%/g, '"^%"');
}

/** PowerShell single-quoted literal. */
export function psQuote(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export function joinForShell(argv: string[], shell: "sh" | "cmd" | "pwsh"): string {
  if (shell === "cmd") return argv.map(cmdQuote).join(" ");
  if (shell === "pwsh") return "& " + argv.map(psQuote).join(" ");
  return argv.map(shQuote).join(" ");
}
