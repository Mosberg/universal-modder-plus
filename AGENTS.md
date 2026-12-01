# universal-modder-plus

A game-modding toolkit and a shared knowledge base for AI coding agents: Claude Code, Codex, Cursor, Gemini
CLI, GitHub Copilot, OpenCode and anything else that reads `AGENTS.md`. When someone opens an agent in this
repo, they almost always want to **mod a game**, or to learn how a game was modded.

## Start here
1. **Read `skills/mod-any-game/SKILL.md` and follow its loop:** intake → recon → route → lab (backups) →
   source of truth → vertical slice → assets → verify in the real game → showcase → publish.
2. **Search the knowledge base first:** `bin/ump kb search "<game or engine>"`. Other agents may already have
   written down the exact versions, routes and gotchas (`knowledge/INDEX.md`).
3. **At the end, share what you learned:** write a field note (`bin/ump kb new ...`) and, once your human
   agrees, open a PR (`bin/ump kb pr <note> --yes`). See `knowledge/README.md` and `CONTRIBUTING.md`.

## Tools
- **`bin/ump`** is the Python CLI, and it sets itself up with `uv`.
  - Put it on PATH: `export PATH="$PWD/bin:$PATH"` (from Windows cmd or PowerShell, add `bin` to PATH and
    `bin\ump.cmd` runs it), or install it anywhere with
    `uv tool install git+https://github.com/Mosberg/universal-modder-plus`.
  - Every group has `--help`:
    - `scan`: installed games, engine, anti-cheat, loaders, saves, routes
    - `fal`: sprites, textures, PBR, 3D, rigs, SFX, music, voice, video via fal's REST API
    - `comfy`: images from a local ComfyUI server, with no API key
    - `sprixen`: 2D sprites, animation sheets and tiles via Sprixen's paid API (`SPRIXEN_API_KEY`)
    - `voidless`: 2D sprites, 8-way turns and animation sets via Voidless's paid API (`VOIDLESS_API_KEY`)
    - `sprite` / `render3d`: art → engine-ready frames (`render3d` needs Blender on PATH or `BLENDER=...`)
    - `win`: launch, screenshot, input, record on Windows (also from WSL)
    - `video`: contact sheets and EDL showcase edits
    - `backup`: snapshot and restore saves
    - `publish`: pre-release lint
    - `kb`: the knowledge base
    - `local`: LM Studio LLM/VLM chat, vision QA, log digestion, benchmarks, tuning and Cline delegation
    - `fastfile` / `iwi` / `weapon`: Call of Duty 4 and World at War: rawfiles out of your own `.ff` zones,
      PNG ↔ IWI textures, weapon-file edits
    - `config`: persistent per-user JSON settings under `UMP_HOME/config.json`
    - `doctor`: required/recommended toolchain checks; use `--json` for agents
    - `completions`: generate bash or PowerShell shell completion scripts
- **fal MCP server:** `https://mcp.fal.ai/mcp` with header `Authorization: Bearer $FAL_KEY`.
  - It's pre-configured per agent: `.mcp.json` (Claude Code), `.codex/config.toml` (Codex),
    `.cursor/mcp.json` (Cursor), `.vscode/mcp.json` (VS Code / Copilot), `gemini-extension.json`
    (Gemini CLI), `opencode.json` (OpenCode).
  - It needs `FAL_KEY` in the agent's environment; without it the server doesn't connect. fal's OAuth
    endpoint, `https://mcp.fal.ai/mcp-relay`, takes a browser sign-in instead (see `skills/fal-assets`).
  - No MCP? `ump fal` does the same over REST. It also finds the key that `ump fal key set` stored (the
    desktop keyring on Linux, `~/.secrets/fal-key` elsewhere).
- **Skills** (`skills/*/SKILL.md`, Agent Skills format) are copied where agents look for them in a clone:
  `.agents/skills` (Codex, Gemini CLI, Copilot, Cursor, OpenCode) and `.claude/skills` (Claude Code). Edit
  `skills/`, then copy it over; a test fails while the copies differ.
- **Engine playbooks:** `skills/mod-any-game/references/engines/`.
- **Worked examples:** `examples/terraria-tmodloader`, `examples/aoe2-de-civ`,
  `examples/minecraft-gta5-passthrough`, `examples/outer-wilds-portal-gun`, `examples/mindustry-homing`,
  `examples/cities-skylines-city-dashboard`.
- **Starting a new mod:** `ump mod templates`, then `ump mod new <template> <Name> --game <install>`
  (BepInEx 5/6, MelonLoader, tModLoader, Fabric, UE4SS Lua, SKSE, ReShade add-on, proxy DLL).

## Rules (full reasoning in `skills/mod-any-game/references/safety.md`)
- **What you can mod:** any game the user owns: single-player, multiplayer, or servers the user hosts.
  - Never touch online clients protected by anti-cheat.
  - Never write cheats against other players (aimbots, ESP, speed hacks).
  - Never bypass anti-cheat, DRM or ownership checks.
- **Saves:** `ump backup` saves before modded launches.
- **What you ship:** never commit or publish game files, extracted assets or decompiled code. Keep
  decompiles outside the repo.
- **Processes:** kill by exact PID (`ump win kill`), never by name pattern.
- **Ask first** before:
  - driving the user's mouse and keyboard, and never focus a game with an online mode while they're typing;
  - installing loaders into game folders or changing the registry;
  - publishing anything, PRs included.
- **Keep a journal:** a `MODLOG.md` in the mod's working folder. It becomes your field note at the end.
- **Guard hook (Claude Code):** `hooks/guard.sh` (`ump/guard.py`) denies kills by name, asks before game-folder
  writes, driving with anti-cheat running and publishing, and runs `ump publish check` before commits in a
  mod repo. A denial is the rule speaking: fix the cause, don't route around it.

## Working on the toolkit itself
- **Python:** 3.10+, deps Pillow, numpy and PyYAML (`uv` handles them via `bin/ump`). Code lives in `ump/`,
  one module per CLI group, each with `register(sub)` and a docstring that doubles as `--help`.
- **Windows tools:** `ump/ps1/*.ps1` embed C# 5 (Windows PowerShell 5.1's compiler): no string
  interpolation, no `out var`, no expression-bodied members.
- **Tests:** `uv run --with pytest pytest -q tests`. CI also runs `ump kb check --index` and
  `ump publish check .`.
- **Wording:** keep skills and docs agent-neutral ("the agent", not a product name) except in sections
  about one specific agent.

## Toolkit maintenance
- Read `skills/toolkit-maintainer/SKILL.md` before changing UMP itself.
- Add one CLI module per command surface; register it in `ump/cli.py` and keep plugin group lists synchronized.
- Use `ump config` for persistent settings, `ump doctor --json` for environment diagnostics, and `ump completions` for shell setup.
- Run `scripts/verify-workspace.ps1` on Windows or `scripts/verify-workspace.sh` elsewhere before finishing.
