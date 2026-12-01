# Universal Modder Plus for VS Code

Full control of [universal-modder-plus](https://github.com/Mosberg/universal-modder-plus) from VS Code. Scan the games you own, start mods from loader templates, generate assets, drive and record the game window, talk to a running mod over the agent bridge, run publish checks, and manage field notes, backups, agents and the safety guard.

**Mod any game you own, offline and single-player only.** The extension runs the toolkit's own `ump` CLI, so it does whatever your clone can do. It reads the command catalog from your clone at startup, so new CLI commands appear without an extension update.

## Getting started
1. Run **Universal Modder Plus: Clone Toolkit…**, or **Set Toolkit Path…** if you already have a clone.
2. Run **Check Setup**. On Windows, also run **Install Windows Capture/Input Tools** once.
3. Open **Mod Studio** (the game-controller icon, or click the status bar item).

The walkthrough covers the same steps: *Help → Get Started → Universal Modder Plus*.

## What's inside

| Area | What you get |
|---|---|
| **Mod Studio** (webview) | 12 tabs:<br>• Games/Scan, New Mod, **All Commands**, Assets, Window, Bridge, Knowledge, Backups, Publish, Video (EDL editor), Agents, Guard & Settings<br>• **All Commands** has a form for every `ump` command and option, built from the argparse catalog, with a live command-line preview |
| **Sidebar** | Mod Project (MODLOG, generation manifests), Games (scan results inline), Running windows, Knowledge Base (by game, plus search results), Templates, Skills & Agents (hooks and guard state, engine playbooks, examples), Backups |
| **Bridge Console** | A REPL in the panel area for the mod's `AgentBridge` on `127.0.0.1:7878`, with history |
| **Commands** | 95 commands. Each command group is listed below. |
| **Languages** | • **WinDrive** (`.windrive`): input scripts for `ump win drive`<br>• **Agent Bridge** (`.umbridge`, `*.bridge.jsonl`)<br>Both have syntax colouring, completion, hover, live errors, code lenses, run buttons and **Shift+Enter** to send a line |
| **JSON validation** | • `.ump-mod`, template `template.json`, showcase EDLs (`*.edl.json`), Claude Code `hooks/hooks.json`, `knowledge/index.json`, `.vscode/ump-studio.json` |
| **Snippets** | C# (Harmony, `AgentBridge.On`, BepInEx config), Lua (UE4SS), Java (Mixin/Fabric), C++ (SKSE, proxy DLL, ReShade), Markdown (MODLOG, field-note front matter, verification claims), bridge, WinDrive, JSON |
| **Debugger** `ump-game` | **F5** launches through `ump win launch` (Steam app id or exe) with `AGENT_BRIDGE_PORT`:<br>• Optional backup before launch<br>• Tails the game log into the Debug Console, with error lines highlighted and counted<br>• Debug Console input goes to the bridge; `!shot`, `!ps`, `!errors` are built-in commands<br>• **Pause** takes a screenshot<br>• **Stop** kills the exact PID |
| **Tasks** | Task type `ump` with `$ump-publish` and `$ump-kb-check` problem matchers. Publish check, kb check, video compile and screenshot tasks are detected automatically. |
| **Problems** | Publish-check findings, and field-note checks on save |
| **AI** | • 12 language-model tools (`#scanGame`, `#kbSearch`, `#modNew`, `#bridge`, `#screenshot`, `#ump`, …) for agent mode; tools that change things ask first<br>• The **`@modder`** chat participant: `/scan /kb /plan /new /triage /verify /fieldnote /cost`. It uses MODLOG context and calls the tools itself<br>• **fal's MCP server**, offered using your stored key |
| **Terminals** | Every terminal gets `ump` on PATH plus `UMP_GUARD`, `UMP_PUBLISH_GUARD`, `UMP_AGENT` and `COMFYUI_URL`. Optionally `FAL_KEY` too. There is also a **ump** terminal profile. |
| **Secrets** | The fal key is kept in VS Code's SecretStorage and passed to `ump` as `FAL_KEY`. It is never written to settings. |
| **Cost guard** | Shows the endpoint price before every paid generation. A session budget appears in the status bar and warns at 80%. |
| **Links** | `vscode://mosberg.universal-modder-plus/scan?game=Terraria` · `/kb?q=bepinex` · `/studio?tab=bridge` · `/new?template=bepinex5` · `/run?args=sprite,fit` (opens the form; never runs directly) |
| **API** | Other extensions can use `run(args)`, `toolkit()` and `bridge(lines)` |

Command groups: Studio & core · Setup · Games · Window & input · Mods & MODLOG · Publish & verify · Backups · Knowledge base · fal · ComfyUI · Sprites & 3D · Video · Bridge · WinDrive · Guard · Agents & skills.

## Safety
- **Untrusted workspaces:** `ump` commands, agents, games and scripts don't run. Settings that pick executables (`umpPath`, `pythonPath`, `toolkitPath`, `agent.cli`, …) are ignored there.
- **Kills:** processes are only ever killed by exact PID, never by name.
- **Input:** before sending input to a game window, the extension checks that you've been idle for 60 seconds, unless you confirm.
- **Confirmations:** commands that change files, spend credits or send input ask before running from the Studio or from AI tools. Settings: `tools.confirmRun` and `fal.confirmBeforeGenerate`.
- **The guard itself** is the toolkit's Claude Code `PreToolUse` hook. This extension sets its environment switches for terminals, shows its state, and can **test a command against it**.

## Why no proposed APIs
Everything uses **stable** VS Code APIs (`engines: ^1.101`):
- language-model tools
- chat participants
- MCP server definition providers
- inline debug adapters
- webview views
- terminal profiles
- environment variable collections

Extensions that declare `enabledApiProposals` can't be published to the Marketplace and only run in VS Code Insiders with a flag, so this one declares none. AI features check that the host supports them and switch off quietly when it doesn't.

## Settings
There are 45 settings under `universalModder.*`. To see them all, open **Mod Studio → Guard & Settings → All settings**. The main ones are `toolkitPath`, `window.process`, `bridge.port`, `fal.budgetUsd`, `guard.enabled`, `guard.publishScope`, `agent.cli` and `studio.openOnStartup`. Persistent CLI settings are managed with `ump config`; toolchain health is available from `ump doctor`, and shell completion scripts are generated with `ump completions`.

## Build
```
npm install
npm run gen        # package.json from tools/gen_manifest.py
npm run typecheck && npm test
npm run package    # → universal-modder-plus-0.1.0.vsix
```
`python python/ump_catalog.py <toolkit>` regenerates `resources/ump-catalog.json`. Run `ump doctor --json` for setup diagnostics, `ump config list` for persistent settings, and `ump completions bash|powershell` for shell setup. This bundled fallback is used when the toolkit can't be read.
