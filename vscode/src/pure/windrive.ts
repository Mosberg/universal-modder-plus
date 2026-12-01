// WinDrive scripts (.windrive): one WinDrive command per line, run with `ump win drive --proc <game> "<cmd>" ...`.
// Lines starting with # are comments; "proc <name>" sets the target; blank lines are skipped.

export const WINDRIVE_COMMANDS: Record<string, { args: string; doc: string }> = {
  focus: { args: "", doc: "Bring the game window to the foreground." },
  move: { args: "<x> <y>", doc: "Move the mouse to client-area coordinates." },
  click: { args: "<x> <y> [right]", doc: "Click at client-area coordinates." },
  mdown: { args: "", doc: "Press the left mouse button." },
  mup: { args: "", doc: "Release the left mouse button." },
  drag: { args: "<x0> <y0> <x1> <y1>", doc: "Drag from one point to another." },
  rel: { args: "<dx> <dy>", doc: "Relative mouse movement (FPS cameras, raw input)." },
  wheel: { args: "<delta>", doc: "Mouse wheel (120 = one notch)." },
  key: { args: "<vk> [tap|down|up]", doc: "Virtual-key event, e.g. key 0x1B (Esc)." },
  hold: { args: "<vk> <ms>", doc: "Hold a key for a number of milliseconds." },
  type: { args: "<text>", doc: "Type text." },
  scanmode: { args: "on|off", doc: "Send scan codes (DirectInput / raw-input games)." },
  rect: { args: "", doc: "Print the window rectangle." },
  size: { args: "<w> <h>", doc: "Set the client-area size." },
  title: { args: "", doc: "Print the window title." },
  fg: { args: "", doc: "Print whether the game is in the foreground." },
  idle: { args: "", doc: "Seconds since the user last touched mouse/keyboard." },
  untop: { args: "", doc: "Drop always-on-top." },
  sleep: { args: "<ms>", doc: "Wait between steps." },
};

export const VK: Record<string, string> = {
  Esc: "0x1B", Enter: "0x0D", Space: "0x20", Tab: "0x09", Backspace: "0x08", Shift: "0x10", Ctrl: "0x11", Alt: "0x12",
  Left: "0x25", Up: "0x26", Right: "0x27", Down: "0x28", W: "0x57", A: "0x41", S: "0x53", D: "0x44", E: "0x45",
  F1: "0x70", F2: "0x71", F3: "0x72", F4: "0x73", F5: "0x74", F6: "0x75", F7: "0x76", F8: "0x77", F9: "0x78",
  F10: "0x79", F11: "0x7A", F12: "0x7B",
};

export interface WinDriveProgram { proc?: string; steps: string[]; errors: { line: number; message: string }[] }

export function parseWindrive(text: string): WinDriveProgram {
  const prog: WinDriveProgram = { steps: [], errors: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [cmd, ...rest] = line.split(/\s+/);
    if (cmd === "proc") { prog.proc = rest.join(" "); return; }
    if (!(cmd in WINDRIVE_COMMANDS)) { prog.errors.push({ line: i + 1, message: `unknown WinDrive command: ${cmd}` }); return; }
    // allow key names: "key Esc" -> "key 0x1B"
    if ((cmd === "key" || cmd === "hold") && rest[0] && VK[rest[0]]) rest[0] = VK[rest[0]];
    const need: Record<string, number> = { move: 2, click: 2, drag: 4, rel: 2, wheel: 1, key: 1, hold: 2, type: 1, size: 2, sleep: 1, scanmode: 1 };
    if ((need[cmd] ?? 0) > rest.length) prog.errors.push({ line: i + 1, message: `${cmd} needs ${WINDRIVE_COMMANDS[cmd].args}` });
    prog.steps.push([cmd, ...rest].join(" "));
  });
  return prog;
}
