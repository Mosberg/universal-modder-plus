# Security

## Reporting a vulnerability
Please report security problems privately, not in a public issue or pull request. Use **Report a
vulnerability** on the repository's **Security** tab (GitHub's private vulnerability reporting). If that button
isn't there, open an issue that asks for a private contact and leave the details out.

There are no release branches: fixes land on `main`.

## What's in scope
The code in this repository: the `ump` CLI (`bin/ump`, `ump/`, the PowerShell tools in `ump/ps1/`), the hooks, the
agent configs and the example mods. The parts where a bug matters most:
- **Secrets.** `ump fal` reads `FAL_KEY` from the environment, the key `ump fal key set` stored (the desktop
  keyring on Linux, `~/.secrets/fal-key` elsewhere) or a `.env` file, and the agent configs pass `FAL_KEY` to
  the fal MCP server. A way for `ump` to leak it, or a common key format that `ump kb check` and
  `ump publish check` miss, is in scope.
- **Persistent settings and diagnostics.** `ump config` reads and writes `UMP_HOME/config.json` (default `~/.universal-modder-plus/config.json`). `ump doctor` reports tool availability but must never print key values or secret file contents.
- **Local input and processes.** `ump win` drives real input on Windows and kills processes by PID. Input that
  reaches a window other than the target game, or a kill that hits the wrong process, is in scope.
- **The Minecraft passthrough examples' links** (GTA V, Outer Wilds) listen on `127.0.0.1:25599` without a token,
  by design (see their READMEs), so any program on the machine can use them. A way to reach one from another machine
  or from a web page is in scope.

Out of scope: problems in the tools and services `ump` calls or downloads (fal, ComfyUI, ffmpeg, Blender, mod
loaders, ReShade, ScriptHookV). Please report those upstream. Requests to get past a game's anti-cheat, DRM or
ownership checks are out of scope too: this project doesn't do that (see `CONTRIBUTING.md`).
