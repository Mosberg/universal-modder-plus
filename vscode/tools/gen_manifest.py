"""Generate package.json's `contributes` (and the rest of the manifest) from one table.

    python tools/gen_manifest.py        # rewrites package.json, keeping devDependencies/scripts

Commands, menus, keybindings and palette visibility live here so they can't drift apart.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
P = "universalModder"

# id, title, category, icon, palette-when ("" = always; "false" = hidden from the palette)
COMMANDS = [
    # studio and core
    ("openStudio", "Open Mod Studio", "Studio", "$(game)", ""),
    ("runCommand", "Run Any ump Command…", "Studio", "$(terminal)", ""),
    ("runCommandInTerminal", "Run Any ump Command in Terminal…", "Studio", "$(terminal-cmd)", ""),
    ("rerunLast", "Re-run Last ump Command", "Studio", "$(debug-rerun)", ""),
    ("refreshAll", "Refresh All Views", "Studio", "$(refresh)", ""),
    ("refreshCatalog", "Reload ump Command Catalog from Toolkit", "Studio", "$(sync)", ""),
    ("showOutput", "Show Output", "Studio", "$(output)", ""),
    ("openTerminal", "Open ump Terminal", "Studio", "$(terminal)", ""),
    ("setToolkitPath", "Set Toolkit (universal-modder-plus Clone) Folder…", "Setup", "$(folder)", ""),
    ("cloneToolkit", "Clone universal-modder-plus…", "Setup", "$(repo-clone)", ""),
    ("installUmp", "Install or Update the ump CLI (uv)", "Setup", "$(cloud-download)", ""),
    ("installClaudePlugin", "Install the Claude Code Plugin…", "Setup", "$(extensions)", ""),
    ("checkSetup", "Check Setup (ump, Python, ffmpeg, Blender, keys)", "Setup", "$(checklist)", ""),
    ("openToolkitFolder", "Open Toolkit Folder", "Setup", "$(folder-opened)", ""),
    ("openReadme", "Open Toolkit README", "Setup", "$(book)", ""),
    # games and recon
    ("refreshGames", "Refresh Installed Games", "Games", "$(refresh)", ""),
    ("scanGame", "Scan Game (Engine, Anti-cheat, Loaders, Routes)…", "Games", "$(search)", ""),
    ("openGameFolder", "Open Game Folder", "Games", "$(folder-opened)", "false"),
    ("revealGameInOs", "Reveal Game Folder in OS", "Games", "$(file-symlink-directory)", "false"),
    ("copyGamePath", "Copy Game Path", "Games", "$(copy)", "false"),
    ("openPlaybook", "Open Engine Playbook", "Games", "$(book)", "false"),
    ("newModForGame", "New Mod for This Game…", "Games", "$(new-folder)", "false"),
    ("launchGame", "Launch Game…", "Window", "$(play)", ""),
    ("debugGame", "Launch Game with Log Tail (Debug)", "Window", "$(debug-alt)", ""),
    ("screenshotGame", "Screenshot Game Window…", "Window", "$(device-camera)", ""),
    ("recordGame", "Record Game Window…", "Window", "$(record)", ""),
    ("listProcesses", "List Game Windows/Processes", "Window", "$(list-flat)", ""),
    ("refreshProcesses", "Refresh Processes", "Window", "$(refresh)", "false"),
    ("killProcess", "Kill Process by PID…", "Window", "$(stop-circle)", ""),
    ("checkIdle", "Check User Idle Time (before driving)", "Window", "$(watch)", ""),
    ("winSetup", "Install Windows Capture/Input Tools (ump win setup)", "Window", "$(tools)", ""),
    # mod project
    ("newMod", "New Mod from Template…", "Mod", "$(new-folder)", ""),
    ("openModlog", "Open MODLOG.md", "Mod", "$(notebook)", ""),
    ("addModlogEntry", "Add MODLOG Entry…", "Mod", "$(add)", ""),
    ("publishCheck", "Publish Check (Workspace Mod)", "Mod", "$(shield)", ""),
    ("publishCheckFolder", "Publish Check This Folder", "Mod", "$(shield)", "false"),
    ("createVerifyBrief", "Create Verifier Brief (VERIFY.md)…", "Mod", "$(checklist)", ""),
    ("runVerifier", "Run Verifier Agent", "Agents", "$(verified)", ""),
    ("markWorkspaceAsMod", "Mark Folder as Mod Project (.ump-mod)", "Mod", "$(tag)", ""),
    # backups
    ("backupCreate", "Back Up a Folder…", "Backup", "$(archive)", ""),
    ("backupSaves", "Back Up Saves of Scanned Game", "Backup", "$(archive)", "false"),
    ("backupRestore", "Restore Backup…", "Backup", "$(history)", ""),
    ("backupDiff", "Diff Backup Against Folder…", "Backup", "$(diff)", ""),
    ("refreshBackups", "Refresh Backups", "Backup", "$(refresh)", "false"),
    # knowledge base
    ("kbSearch", "Search Knowledge Base…", "Knowledge", "$(search)", ""),
    ("kbOpenNote", "Open Field Note", "Knowledge", "$(go-to-file)", "false"),
    ("kbNew", "New Field Note…", "Knowledge", "$(new-file)", ""),
    ("kbCheck", "Check All Field Notes", "Knowledge", "$(check-all)", ""),
    ("kbCheckCurrent", "Check This Field Note", "Knowledge", "$(check)", "editorLangId == markdown"),
    ("kbIndex", "Rebuild Knowledge Index", "Knowledge", "$(list-ordered)", ""),
    ("kbSync", "Sync Knowledge Base from GitHub", "Knowledge", "$(cloud-download)", ""),
    ("kbPr", "Open Pull Request with This Note…", "Knowledge", "$(git-pull-request)", "editorLangId == markdown"),
    ("modlogToFieldNote", "Draft Field Note from MODLOG", "Knowledge", "$(sparkle)", ""),
    # assets
    ("setFalKey", "Set fal API Key…", "Assets", "$(key)", ""),
    ("clearFalKey", "Remove fal API Key", "Assets", "$(trash)", ""),
    ("falKeyStatus", "fal Key Status", "Assets", "$(info)", ""),
    ("falSprite", "Generate Sprite (fal)…", "Assets", "$(symbol-color)", ""),
    ("falImage", "Generate Image (fal)…", "Assets", "$(file-media)", ""),
    ("falSfx", "Generate Sound Effect (fal)…", "Assets", "$(unmute)", ""),
    ("falMusic", "Generate Music (fal)…", "Assets", "$(music)", ""),
    ("falModel3d", "Image to 3D Model (fal)…", "Assets", "$(package)", ""),
    ("falPrice", "fal Price for Endpoint…", "Assets", "$(credit-card)", ""),
    ("falSpend", "Show Generation Spend (Manifests)", "Assets", "$(graph)", ""),
    ("comfyStatus", "ComfyUI Status", "Assets", "$(pulse)", ""),
    ("comfyImage", "Generate Image (Local ComfyUI)…", "Assets", "$(file-media)", ""),
    ("comfyRun", "Run ComfyUI Workflow…", "Assets", "$(run-all)", ""),
    ("spriteFit", "Fit Sprite to Size…", "Assets", "$(screen-normal)", ""),
    ("spriteCutout", "Cut Out Sprite Background…", "Assets", "$(scissors)", ""),
    ("spritePreview", "Sprite Preview Sheet…", "Assets", "$(preview)", ""),
    ("render3d", "Render 3D Model to Sprite Frames…", "Assets", "$(symbol-structure)", ""),
    # video
    ("newEdl", "New Showcase Edit (EDL)", "Video", "$(new-file)", ""),
    ("videoCompile", "Compile Showcase Video from EDL", "Video", "$(play-circle)", ""),
    ("videoPreview", "Compile Preview (Half Resolution)", "Video", "$(eye)", ""),
    ("videoContact", "Contact Sheet for Clip…", "Video", "$(layout)", ""),
    # bridge and input scripts
    ("bridgePing", "Bridge: Ping Game", "Bridge", "$(radio-tower)", ""),
    ("bridgeSend", "Bridge: Send Command…", "Bridge", "$(send)", ""),
    ("bridgeObserve", "Bridge: Observe", "Bridge", "$(eye)", ""),
    ("bridgeRunScript", "Bridge: Run This Script", "Bridge", "$(run)", "editorLangId == ump-bridge"),
    ("bridgeSendLine", "Bridge: Send Current Line", "Bridge", "$(debug-line-by-line)", "editorLangId == ump-bridge"),
    ("newBridgeScript", "Bridge: New Script", "Bridge", "$(new-file)", ""),
    ("windriveRunScript", "WinDrive: Run This Script", "Input", "$(run)", "editorLangId == windrive"),
    ("windriveSendSelection", "WinDrive: Run Selection or Line", "Input", "$(debug-line-by-line)", "editorLangId == windrive"),
    ("newWindriveScript", "WinDrive: New Script", "Input", "$(new-file)", ""),
    # guard
    ("toggleGuard", "Toggle Safety Guard (UMP_GUARD) for Terminals", "Guard", "$(shield)", ""),
    ("setPublishGuard", "Set Commit Guard Scope…", "Guard", "$(git-commit)", ""),
    ("testGuard", "Test Guard on a Command…", "Guard", "$(beaker)", ""),
    # skills and agents
    ("openSkill", "Open Skill", "Agents", "$(book)", "false"),
    ("openAgent", "Open Agent Definition", "Agents", "$(person)", "false"),
    ("startAgent", "Start Agent in Terminal…", "Agents", "$(play)", ""),
    ("startOrchestrator", "Start Mod Orchestrator (Multi-Agent)", "Agents", "$(organization)", ""),
    ("askAgentWithSkill", "Ask Agent with Skill…", "Agents", "$(comment-discussion)", ""),
    ("refreshToolkit", "Refresh Skills & Agents", "Agents", "$(refresh)", "false"),
    ("refreshTemplates", "Refresh Templates", "Mod", "$(refresh)", "false"),
    ("refreshProject", "Refresh Mod Project", "Mod", "$(refresh)", "false"),
    ("refreshKnowledge", "Refresh Knowledge", "Knowledge", "$(refresh)", "false"),
]

VIEWS = [
    ("project", "Mod Project"), ("games", "Games"), ("processes", "Running"), ("knowledge", "Knowledge Base"),
    ("templates", "Templates"), ("toolkit", "Skills & Agents"), ("backups", "Backups"),
]


def cmd(i):
    return f"{P}.{i}"


def build(existing):
    commands = [{"command": cmd(i), "title": t, "category": "Universal Modder Plus",
                 "icon": ic} for i, t, c, ic, _ in COMMANDS]
    palette = [{"command": cmd(i), "when": w} for i, _, _, _, w in COMMANDS if w]

    def vt(view, *ids):
        return [{"command": cmd(i), "when": f"view == {P}.{view}", "group": "navigation@" + str(n)} for n, i in enumerate(ids)]

    def vi(view, ctx, *ids, inline=True):
        out = []
        for n, i in enumerate(ids):
            out.append({"command": cmd(i), "when": f"view == {P}.{view} && viewItem =~ /{ctx}/",
                        "group": ("inline@" if inline else "1_actions@") + str(n)})
        return out

    menus = {
        "commandPalette": palette,
        "view/title": (
            vt("project", "newMod", "openStudio", "refreshProject") + vt("games", "scanGame", "refreshGames")
            + vt("processes", "screenshotGame", "refreshProcesses") + vt("knowledge", "kbSearch", "kbNew", "refreshKnowledge")
            + vt("templates", "newMod", "refreshTemplates") + vt("toolkit", "startAgent", "refreshToolkit")
            + vt("backups", "backupCreate", "refreshBackups")
        ),
        "view/item/context": (
            vi("games", "game", "scanGame", "newModForGame")
            + vi("games", "game", "openGameFolder", "revealGameInOs", "copyGamePath", "launchGame", "debugGame",
                 "backupSaves", "openPlaybook", inline=False)
            + vi("processes", "process", "screenshotGame", "killProcess")
            + vi("knowledge", "note", "kbOpenNote")
            + vi("templates", "template", "newMod")
            + vi("toolkit", "skill", "openSkill", "askAgentWithSkill")
            + vi("toolkit", "agent", "openAgent", "startAgent")
            + vi("backups", "backup", "backupRestore", "backupDiff")
            + vi("project", "modlog", "addModlogEntry")
            + vi("project", "projectRoot", "publishCheck", "createVerifyBrief", "runVerifier", inline=False)
        ),
        "explorer/context": [
            {"command": cmd("publishCheckFolder"), "when": "explorerResourceIsFolder", "group": "7_ump@1"},
            {"command": cmd("newMod"), "when": "explorerResourceIsFolder", "group": "7_ump@2"},
            {"command": cmd("backupCreate"), "when": "explorerResourceIsFolder", "group": "7_ump@3"},
            {"command": cmd("markWorkspaceAsMod"), "when": "explorerResourceIsFolder", "group": "7_ump@4"},
            {"command": cmd("comfyRun"), "when": "resourceExtname == .json", "group": "7_ump@5"},
            {"command": cmd("spriteFit"), "when": "resourceExtname == .png", "group": "7_ump@6"},
            {"command": cmd("spriteCutout"), "when": "resourceExtname == .png", "group": "7_ump@7"},
            {"command": cmd("falModel3d"), "when": "resourceExtname =~ /\\.(png|jpg|jpeg|webp)$/", "group": "7_ump@8"},
            {"command": cmd("render3d"), "when": "resourceExtname == .glb", "group": "7_ump@9"},
            {"command": cmd("videoContact"), "when": "resourceExtname =~ /\\.(mp4|mkv|mov)$/", "group": "7_ump@10"},
            {"command": cmd("videoCompile"), "when": "resourceFilename =~ /\\.edl\\.json$/", "group": "7_ump@11"},
        ],
        "editor/title": [
            {"command": cmd("bridgeRunScript"), "when": "editorLangId == ump-bridge", "group": "navigation@1"},
            {"command": cmd("windriveRunScript"), "when": "editorLangId == windrive", "group": "navigation@1"},
            {"command": cmd("videoCompile"), "when": "resourceFilename =~ /\\.edl\\.json$/", "group": "navigation@1"},
            {"command": cmd("kbCheckCurrent"), "when": "resourcePath =~ /knowledge[\\\\/](games|techniques)[\\\\/]/", "group": "navigation@1"},
        ],
        "editor/context": [
            {"command": cmd("bridgeSendLine"), "when": "editorLangId == ump-bridge", "group": "ump@1"},
            {"command": cmd("windriveSendSelection"), "when": "editorLangId == windrive", "group": "ump@1"},
            {"command": cmd("addModlogEntry"), "when": "resourceFilename == MODLOG.md", "group": "ump@1"},
        ],
    }

    keybindings = [
        {"command": cmd("openStudio"), "key": "ctrl+alt+m", "mac": "cmd+alt+m"},
        {"command": cmd("runCommand"), "key": "ctrl+alt+u", "mac": "cmd+alt+u"},
        {"command": cmd("screenshotGame"), "key": "ctrl+alt+s", "mac": "cmd+alt+s", "when": "!editorTextFocus || editorReadonly"},
        {"command": cmd("bridgeSendLine"), "key": "shift+enter", "when": "editorTextFocus && editorLangId == ump-bridge"},
        {"command": cmd("windriveSendSelection"), "key": "shift+enter", "when": "editorTextFocus && editorLangId == windrive"},
        {"command": cmd("addModlogEntry"), "key": "ctrl+alt+l", "mac": "cmd+alt+l"},
    ]

    s = lambda **kw: kw  # noqa: E731
    config = {
        "title": "Universal Modder Plus",
        "properties": {
            f"{P}.toolkitPath": s(type="string", default="", scope="machine-overridable",
                                  markdownDescription="Folder of a `universal-modder-plus` clone. Gives `bin/ump`, the skills, agents, knowledge base, hooks and templates. Empty: detected from the workspace, then `ump` on PATH."),
            f"{P}.umpPath": s(type="string", default="", scope="machine-overridable",
                             markdownDescription="Explicit path to the `ump` executable (`ump`, `ump.cmd`, or `bin/ump`). Overrides `#universalModder.toolkitPath#`."),
            f"{P}.pythonPath": s(type="string", default="", scope="machine-overridable",
                                 markdownDescription="Python 3.10+ used to read the command catalog from the toolkit. Empty: `python3`, `python`, `py -3`."),
            f"{P}.wslDistro": s(type="string", default="", markdownDescription="Run `ump` inside this WSL distro from Windows (`wsl -d <distro> ump ...`). Empty: run natively."),
            f"{P}.defaultAuthor": s(type="string", default="", description="Author name for new mods and field notes."),
            f"{P}.agentName": s(type="string", default="", markdownDescription="Agent + model credited in field notes, e.g. `Claude Code (Opus 5.5)` (sets `UMP_AGENT`)."),
            f"{P}.modsFolder": s(type="string", default="", description="Default parent folder for new mods (empty: first workspace folder)."),
            f"{P}.defaultGame": s(type="string", default="", description="Game name or path used when a command needs one and none is selected."),
            f"{P}.terminal.addToPath": s(type="boolean", default=True, markdownDescription="Put the toolkit's `bin/` on PATH in integrated terminals."),
            f"{P}.terminal.injectFalKey": s(type="boolean", default=False, markdownDescription="Also set `FAL_KEY` (from the secure store) in integrated terminals, so agents started there can use fal. Not persisted across restarts."),
            f"{P}.output.reveal": s(type="string", enum=["always", "onError", "never"], default="onError", description="When to show the output channel after a ump command."),
            f"{P}.output.runLongCommandsInTerminal": s(type="boolean", default=True, markdownDescription="Run long or interactive commands (`win record`, `kb pr`, `fal key set`, `backup restore`) in a terminal."),
            f"{P}.catalog.autoRefresh": s(type="boolean", default=True, description="Re-read the ump command catalog from the toolkit at startup so new CLI features show up."),
            f"{P}.studio.openOnStartup": s(type="string", enum=["never", "modProject", "always"], default="modProject", description="Open Mod Studio when VS Code starts."),
            f"{P}.statusBar.enabled": s(type="boolean", default=True, description="Show the mod project, bridge and guard in the status bar."),
            f"{P}.games.scanOnStartup": s(type="boolean", default=True, description="List installed games when the Games view opens."),
            f"{P}.comfy.url": s(type="string", default="http://127.0.0.1:8188", markdownDescription="ComfyUI server (`COMFYUI_URL`)."),
            f"{P}.lmStudio.url": s(type="string", default="http://127.0.0.1:1234", markdownDescription="LM Studio OpenAI-compatible server (`LM_STUDIO_BASE_URL`)."),
            f"{P}.lmStudio.model": s(type="string", default="", markdownDescription="Default LM Studio LLM model (empty: loaded/preferred model)."),
            f"{P}.lmStudio.vlmModel": s(type="string", default="", markdownDescription="Default LM Studio VLM model for vision and screenshots."),
            f"{P}.lmStudio.timeout": s(type="number", default=300, description="LM Studio request timeout in seconds."),
            f"{P}.lmStudio.context": s(type="number", default=32768, description="Default context length for LM Studio loads."),
            f"{P}.lmStudio.ledger": s(type="string", default="", markdownDescription="Optional offload ledger path (`UMP_OFFLOAD_LEDGER`)."),
            f"{P}.fal.quality": s(type="string", enum=["low", "medium", "high"], default="medium", description="Default sprite quality (cost: low < medium < high)."),
            f"{P}.fal.outputFolder": s(type="string", default="assets/gen", description="Where generated assets land (relative to the mod folder)."),
            f"{P}.fal.confirmBeforeGenerate": s(type="boolean", default=True, description="Show the endpoint price and ask before every paid generation."),
            f"{P}.fal.budgetUsd": s(type="number", default=0, markdownDescription="Session budget in USD for paid generation; 0 = no budget. Warns at 80%."),
            f"{P}.fal.mcpServer": s(type="boolean", default=True, markdownDescription="Offer fal's MCP server (`https://mcp.fal.ai/mcp`) to VS Code's chat with the stored key."),
            f"{P}.bridge.host": s(type="string", default="127.0.0.1", description="Agent bridge host (loopback only by design)."),
            f"{P}.bridge.port": s(type="number", default=7878, markdownDescription="Agent bridge port (`AGENT_BRIDGE_PORT` the mod was launched with)."),
            f"{P}.bridge.timeoutMs": s(type="number", default=10000, description="Timeout per bridge command."),
            f"{P}.bridge.setPortOnLaunch": s(type="boolean", default=True, markdownDescription="Set `AGENT_BRIDGE_PORT` when launching games from VS Code."),
            f"{P}.window.process": s(type="string", default="", markdownDescription="Default game process/window for `win shot`, `drive`, `record` (exe name regex, e.g. `Terraria`)."),
            f"{P}.window.screenshotScale": s(type="number", default=0.33, description="Scaled copy written next to each screenshot (cheap to look at)."),
            f"{P}.window.screenshotFolder": s(type="string", default="shots", description="Screenshot folder (relative to the mod folder)."),
            f"{P}.window.recordSeconds": s(type="number", default=30, description="Default recording length."),
            f"{P}.window.recordFps": s(type="number", default=60, description="Recording frame rate."),
            f"{P}.window.checkIdleBeforeDriving": s(type="boolean", default=True, description="Before sending input, check the user has been idle (refuse under 60 s unless confirmed)."),
            f"{P}.kb.checkOnSave": s(type="boolean", default=True, description="Run `ump kb check` on saved field notes and show problems."),
            f"{P}.kb.searchLimit": s(type="number", default=25, description="Results per knowledge search."),
            f"{P}.kb.remote": s(type="boolean", default=False, description="Search the synced GitHub copy even inside a clone."),
            f"{P}.publish.problems": s(type="boolean", default=True, description="Show `ump publish check` findings in the Problems panel."),
            f"{P}.guard.enabled": s(type="boolean", default=True, markdownDescription="Safety guard for agents started in VS Code terminals (sets `UMP_GUARD=off` when disabled). The guard itself is a Claude Code hook in the toolkit."),
            f"{P}.guard.publishScope": s(type="string", enum=["mod", "all", "off"], default="mod",
                                         enumDescriptions=["Repos with MODLOG.md or .ump-mod", "Every git repo", "Don't check commits"],
                                         markdownDescription="`UMP_PUBLISH_GUARD` for terminals: which repos get `ump publish check` before commits."),
            f"{P}.agent.cli": s(type="string", default="claude", markdownDescription="Agent CLI started by agent commands (e.g. `claude`, `codex`, `gemini`)."),
            f"{P}.agent.pluginPrefix": s(type="string", default="universal-modder-plus:", markdownDescription="Prefix for plugin agents (`universal-modder-plus:mod-verifier`). Empty when agents were copied to `.claude/agents`."),
            f"{P}.agent.extraArgs": s(type="array", items={"type": "string"}, default=[], description="Extra arguments for the agent CLI."),
            f"{P}.debug.logPollMs": s(type="number", default=500, description="How often the game debugger polls the log file."),
            f"{P}.chat.includeModlog": s(type="boolean", default=True, markdownDescription="`@modder` includes the tail of MODLOG.md as context."),
            f"{P}.chat.modlogLines": s(type="number", default=60, description="MODLOG lines given to @modder."),
            f"{P}.tools.confirmRun": s(type="boolean", default=True, markdownDescription="Ask before language-model tools run `ump` commands that change things."),
        },
    }

    languages = [
        {"id": "ump-bridge", "aliases": ["Agent Bridge Script", "ump-bridge"], "extensions": [".umbridge"],
         "filenamePatterns": ["*.bridge.jsonl"], "configuration": "./languages/ump-bridge.language-configuration.json",
         "icon": {"light": "./media/bridge.svg", "dark": "./media/bridge.svg"}},
        {"id": "windrive", "aliases": ["WinDrive Script", "windrive"], "extensions": [".windrive"],
         "configuration": "./languages/windrive.language-configuration.json",
         "icon": {"light": "./media/windrive.svg", "dark": "./media/windrive.svg"}},
        {"id": "json", "filenames": [".ump-mod"]},
    ]
    grammars = [
        {"language": "ump-bridge", "scopeName": "source.ump-bridge", "path": "./syntaxes/ump-bridge.tmLanguage.json"},
        {"language": "windrive", "scopeName": "source.windrive", "path": "./syntaxes/windrive.tmLanguage.json"},
    ]
    json_validation = [
        {"fileMatch": ".ump-mod", "url": "./schemas/ump-mod.schema.json"},
        {"fileMatch": ["**/ump/templates/*/template.json"], "url": "./schemas/template.schema.json"},
        {"fileMatch": ["*.edl.json", "edl.json"], "url": "./schemas/edl.schema.json"},
        {"fileMatch": ["**/hooks/hooks.json"], "url": "./schemas/claude-hooks.schema.json"},
        {"fileMatch": ["**/knowledge/index.json"], "url": "./schemas/kb-index.schema.json"},
        {"fileMatch": ["**/.vscode/ump-studio.json", "ump-studio.json"], "url": "./schemas/ump-studio.schema.json"},
    ]
    snippets = [{"language": l, "path": f"./snippets/{f}.json"} for l, f in [
        ("csharp", "csharp"), ("lua", "lua"), ("java", "java"), ("cpp", "cpp"), ("markdown", "markdown"),
        ("ump-bridge", "ump-bridge"), ("windrive", "windrive"), ("json", "json")]]

    debuggers = [{
        "type": "ump-game", "label": "Game (Universal Modder Plus)", "languages": ["ump-bridge", "windrive", "csharp", "lua", "java", "cpp"],
        "configurationAttributes": {"launch": {
            "properties": {
                "steamAppId": {"type": "string", "description": "Launch through Steam by app id (ump win launch --steam)."},
                "exe": {"type": "string", "description": "Or launch this executable."},
                "args": {"type": "array", "items": {"type": "string"}, "default": [], "description": "Arguments passed to the game (after --)."},
                "process": {"type": "string", "description": "Process/window name to watch and to kill on stop (e.g. Terraria)."},
                "logFile": {"type": "string", "description": "Log to tail into the Debug Console (BepInEx/LogOutput.log, client.log, Player.log, UE4SS.log, latest.log...). ${env:USERPROFILE} works."},
                "errorPattern": {"type": "string", "default": "(?i)\\b(error|exception|fatal|fail(ed)?)\\b", "description": "Regex marking log lines as errors (red, and counted)."},
                "bridgePort": {"type": "number", "description": "Set AGENT_BRIDGE_PORT for the game and accept bridge commands typed in the Debug Console."},
                "env": {"type": "object", "additionalProperties": {"type": "string"}, "description": "Extra environment variables (only for exe launches)."},
                "backupBeforeLaunch": {"type": "string", "description": "Folder to `ump backup create` before launch (e.g. the saves folder)."},
                "screenshotOnStop": {"type": "boolean", "default": False, "description": "Screenshot the game window before stopping."},
                "killOnStop": {"type": "boolean", "default": True, "description": "Kill the game (exact PID) when the session stops."},
                "preLaunchTask": {"type": "string"},
            },
            "anyOf": [{"required": ["steamAppId"]}, {"required": ["exe"]}],
        }},
        "initialConfigurations": [{
            "type": "ump-game", "request": "launch", "name": "Launch game (ump)", "exe": "C:/Games/Game/Game.exe",
            "process": "", "logFile": "", "bridgePort": 7878, "killOnStop": True}],
        "configurationSnippets": [
            {"label": "Universal Modder Plus: Steam game", "description": "Launch by Steam app id and tail a log",
             "body": {"type": "ump-game", "request": "launch", "name": "${1:Game}", "steamAppId": "${2:105600}", "process": "${3:Terraria}",
                      "logFile": "${4:^\"\\${env:USERPROFILE}/Documents/My Games/Terraria/tModLoader-Logs/client.log\"}", "bridgePort": 7878}},
            {"label": "Universal Modder Plus: BepInEx game", "description": "Launch an exe and tail BepInEx/LogOutput.log",
             "body": {"type": "ump-game", "request": "launch", "name": "${1:Game}", "exe": "${2:C:/Games/Game/Game.exe}", "process": "${3:Game}",
                      "logFile": "${4:C:/Games/Game/BepInEx/LogOutput.log}", "bridgePort": 7878, "backupBeforeLaunch": ""}},
            {"label": "Universal Modder Plus: Unreal + UE4SS", "description": "Launch an exe and tail UE4SS.log",
             "body": {"type": "ump-game", "request": "launch", "name": "${1:Game}", "exe": "${2:C:/Games/Game/Game/Binaries/Win64/Game-Win64-Shipping.exe}",
                      "process": "${3:Game-Win64-Shipping}", "logFile": "${4:C:/Games/Game/Game/Binaries/Win64/ue4ss/UE4SS.log}"}},
        ],
    }]

    tools = [
        ("ump_project_context", "projectContext", "Mod project context", "Returns the current mod project: its .ump-mod marker (template), the tail of MODLOG.md, the toolkit path and the guard settings. Call first when helping with a mod.", {}),
        ("ump_scan", "scanGame", "Scan a game", "Fingerprints an installed PC game with `ump scan --json`: engine and version, managed vs native, anti-cheat, installed mod loaders, save folders, ranked modding routes and the engine playbook to read. Pass an empty game to list installed games instead.",
         {"game": {"type": "string", "description": "Game name, Steam app id or install path; empty lists installed games."}}),
        ("ump_kb_search", "kbSearch", "Search modding knowledge base", "Searches universal-modder-plus's field notes (how other agents modded games: versions, routes, gotchas). Use before starting work on any game or engine.",
         {"query": {"type": "string"}, "engine": {"type": "string"}, "route": {"type": "string"}}),
        ("ump_kb_show", "kbShow", "Read a field note", "Returns the full text of a knowledge-base note by its path from ump_kb_search.", {"path": {"type": "string"}}),
        ("ump_mod_templates", "modTemplates", "List mod templates", "Lists the loader templates `ump mod new` can create (BepInEx, MelonLoader, tModLoader, Fabric, UE4SS, SKSE, ReShade add-on, proxy DLL).", {}),
        ("ump_mod_new", "modNew", "Create a mod from a template", "Creates a new mod folder from a loader template, with MODLOG.md and the agent bridge.",
         {"template": {"type": "string"}, "name": {"type": "string", "description": "PascalCase"}, "game": {"type": "string"}, "dir": {"type": "string"}}),
        ("ump_publish_check", "publishCheck", "Check a mod before publishing", "Runs `ump publish check` on a folder: finds game files, decompiled code and leaked keys.", {"folder": {"type": "string"}, "game": {"type": "string"}}),
        ("ump_backup_create", "backupCreate", "Back up a folder", "Snapshots a folder (saves, config) with `ump backup create` before changing it.", {"folder": {"type": "string"}, "name": {"type": "string"}}),
        ("ump_bridge", "bridge", "Send an agent-bridge command", "Sends one JSON command (e.g. {\"cmd\":\"observe\"}) to a running mod's agent bridge on 127.0.0.1 and returns the reply.", {"command": {"type": "string", "description": "One JSON object on one line"}, "port": {"type": "number"}}),
        ("ump_win_shot", "screenshot", "Screenshot the game window", "Captures the game window (GPU-safe) with `ump win shot` and returns the scaled screenshot.", {"process": {"type": "string"}}),
        ("ump_fal_price", "falPrice", "Price a fal endpoint", "Returns the current unit price of a fal endpoint (cost guard).", {"endpoint": {"type": "string"}}),
        ("ump_local", "lmStudio", "Use local LM Studio", "Runs Universal Modder Plus local LM Studio commands for model discovery, chat, vision, log digestion, benchmarks and Cline delegation.", {"args": {"type": "array", "items": {"type": "string"}, "description": "Arguments after `ump local`, e.g. [\"doctor\"] or [\"vision\",\"QA this\",\"--image\",\"shot.png\",\"--json\"]"}}),
        ("ump_run", "ump", "Run a ump command", "Runs any `ump` CLI command (arguments as a list, without the leading 'ump'), e.g. [\"sprite\",\"fit\",\"in.png\",\"--size\",\"32\"]. Commands that change things ask the user first.",
         {"args": {"type": "array", "items": {"type": "string"}}}),
    ]
    lm_tools = []
    for name, ref, disp, desc, props in tools:
        req = [k for k in props if k in ("path", "template", "name", "folder", "command", "endpoint", "args")]
        lm_tools.append({
            "name": name, "toolReferenceName": ref, "displayName": disp, "modelDescription": desc,
            "userDescription": disp, "canBeReferencedInPrompt": True, "icon": "$(game)", "tags": ["universal-modder-plus", "modding"],
            "inputSchema": {"type": "object", "properties": props, **({"required": req} if req else {})},
        })

    contributes = {
        "viewsContainers": {"activitybar": [{"id": "universalModder", "title": "Universal Modder Plus", "icon": "media/activity.svg"}],
                            "panel": [{"id": "universalModderPanel", "title": "Mod Bridge", "icon": "media/bridge.svg"}]},
        "views": {
            "universalModder": [{"id": f"{P}.{v}", "name": n, "contextualTitle": "Universal Modder Plus"} for v, n in VIEWS],
            "universalModderPanel": [{"type": "webview", "id": f"{P}.bridgeConsole", "name": "Bridge Console"}],
        },
        "viewsWelcome": [
            {"view": f"{P}.project", "contents": "No mod project open.\n[New Mod from Template](command:universalModder.newMod)\n[Open Mod Studio](command:universalModder.openStudio)\nA mod project is a folder with MODLOG.md or .ump-mod.", "when": "!universalModder.isModProject"},
            {"view": f"{P}.games", "contents": "No games found yet. `ump` must be reachable.\n[Check Setup](command:universalModder.checkSetup)\n[Set Toolkit Folder](command:universalModder.setToolkitPath)\n[Install ump CLI](command:universalModder.installUmp)"},
            {"view": f"{P}.toolkit", "contents": "Skills and agents come from a universal-modder-plus clone.\n[Set Toolkit Folder](command:universalModder.setToolkitPath)\n[Clone universal-modder-plus](command:universalModder.cloneToolkit)"},
            {"view": f"{P}.processes", "contents": "No game windows (Windows or WSL only).\n[Launch Game](command:universalModder.launchGame)"},
        ],
        "commands": commands,
        "menus": menus,
        "keybindings": keybindings,
        "configuration": config,
        "languages": languages,
        "grammars": grammars,
        "jsonValidation": json_validation,
        "snippets": snippets,
        "debuggers": debuggers,
        "taskDefinitions": [{"type": "ump", "required": ["args"], "properties": {
            "args": {"type": "array", "items": {"type": "string"}, "description": "ump arguments, e.g. [\"publish\",\"check\",\".\"]"},
            "cwd": {"type": "string"}, "label": {"type": "string"}}}],
        "problemMatchers": [
            {"name": "ump-publish", "label": "ump publish check", "owner": "ump-publish", "source": "ump publish", "fileLocation": ["relative", "${cwd}"],
             "pattern": {"regexp": "^(FAIL|WARN)\\s+(.*?)(?::\\s| in )([^\\s(]+)", "severity": 1, "message": 2, "file": 3}},
            {"name": "ump-kb-check", "label": "ump kb check", "owner": "ump-kb", "source": "ump kb", "fileLocation": "autoDetect",
             "severity": "error", "pattern": {"regexp": "^FAIL (.+?\\.md): (.*)$", "file": 1, "message": 2}},
        ],
        "languageModelTools": lm_tools,
        "chatParticipants": [{
            "id": f"{P}.modder", "name": "modder", "fullName": "Universal Modder Plus", "isSticky": True,
            "description": "Mod any PC game you own: recon, routes, mods, assets, verification, field notes",
            "commands": [
                {"name": "scan", "description": "Fingerprint a game and suggest the modding route"},
                {"name": "kb", "description": "Search field notes from other agents"},
                {"name": "plan", "description": "Plan a mod: route, vertical slice, assets, verification"},
                {"name": "new", "description": "Pick a loader template and create the mod"},
                {"name": "triage", "description": "Explain a crash from the latest log"},
                {"name": "verify", "description": "Write the verifier's claims for the current mod"},
                {"name": "fieldnote", "description": "Draft a field note from MODLOG.md"},
                {"name": "cost", "description": "Estimate generation cost for planned assets"},
            ],
            "disambiguation": [{"category": "game_modding", "description": "The user wants to mod, reverse engineer, or make assets for a PC game they own.",
                                "examples": ["add a homing missile to Terraria", "what engine is this game?", "make a BepInEx plugin"]}],
        }],
        "mcpServerDefinitionProviders": [{"id": f"{P}.fal", "label": "fal (Universal Modder Plus)"}],
        "terminal": {"profiles": [{"id": f"{P}.terminal", "title": "ump (Universal Modder Plus)", "icon": "game"}]},
        "walkthroughs": [{
            "id": "gettingStarted", "title": "Mod any game with Universal Modder Plus",
            "description": "Set up the toolkit, find your games and build a first mod you can see working in game.",
            "steps": [
                {"id": "toolkit", "title": "Get the toolkit", "description": "Clone universal-modder-plus (skills, agents, knowledge, templates) or point to an existing clone.\n[Clone](command:universalModder.cloneToolkit)\n[Choose Folder](command:universalModder.setToolkitPath)", "media": {"markdown": "walkthrough/toolkit.md"}, "completionEvents": ["onSettingChanged:universalModder.toolkitPath", "onCommand:universalModder.cloneToolkit"]},
                {"id": "setup", "title": "Check your setup", "description": "ump, Python, ffmpeg, Blender and keys.\n[Check Setup](command:universalModder.checkSetup)", "media": {"markdown": "walkthrough/setup.md"}, "completionEvents": ["onCommand:universalModder.checkSetup"]},
                {"id": "games", "title": "Find and scan a game", "description": "See engine, anti-cheat, loaders and routes.\n[Scan Game](command:universalModder.scanGame)", "media": {"markdown": "walkthrough/scan.md"}, "completionEvents": ["onCommand:universalModder.scanGame"]},
                {"id": "kb", "title": "Read what others learned", "description": "Search field notes before you start.\n[Search Knowledge](command:universalModder.kbSearch)", "media": {"markdown": "walkthrough/kb.md"}, "completionEvents": ["onCommand:universalModder.kbSearch"]},
                {"id": "newmod", "title": "Start a mod from a template", "description": "A building mod with a test action and the agent bridge.\n[New Mod](command:universalModder.newMod)", "media": {"markdown": "walkthrough/newmod.md"}, "completionEvents": ["onCommand:universalModder.newMod"]},
                {"id": "assets", "title": "Assets: fal or local", "description": "Store a fal key securely, or use your own ComfyUI.\n[Set fal Key](command:universalModder.setFalKey)\n[ComfyUI Status](command:universalModder.comfyStatus)", "media": {"markdown": "walkthrough/assets.md"}, "completionEvents": ["onCommand:universalModder.setFalKey", "onCommand:universalModder.comfyStatus"]},
                {"id": "studio", "title": "Open Mod Studio", "description": "Every ump command as a form, plus the bridge, window, assets, video and knowledge.\n[Open Studio](command:universalModder.openStudio)", "media": {"markdown": "walkthrough/studio.md"}, "completionEvents": ["onCommand:universalModder.openStudio"]},
                {"id": "verify", "title": "Verify in the real game", "description": "Launch with log tail, then let the verifier check the claims.\n[Debug Game](command:universalModder.debugGame)\n[Run Verifier](command:universalModder.runVerifier)", "media": {"markdown": "walkthrough/verify.md"}, "completionEvents": ["onCommand:universalModder.runVerifier"]},
            ],
        }],
    }

    activation = [
        "onStartupFinished", "workspaceContains:**/MODLOG.md", "workspaceContains:**/.ump-mod", "workspaceContains:ump/cli.py",
        "onDebugResolve:ump-game", "onDebugDynamicConfigurations:ump-game", "onLanguage:ump-bridge", "onLanguage:windrive",
        "onTerminalProfile:universalModder.terminal", "onUri", "onWebviewPanel:universalModder.studio",
    ]

    pkg = dict(existing)
    pkg.update({
        "name": "universal-modder-plus", "displayName": "Universal Modder Plus", "publisher": "mosberg",
        "description": "Full control of universal-modder-plus from VS Code: scan games, start mods from loader templates, generate assets, drive and record the game, talk to the agent bridge, check and publish, field notes, agents, guard, a game debugger and chat tools.",
        "version": existing.get("version", "0.1.0") if existing.get("version") != "1.0.0" else "0.1.0",
        "license": "MIT", "icon": "media/icon.png",
        "repository": {"type": "git", "url": "https://github.com/Mosberg/universal-modder-plus"},
        "engines": {"vscode": "^1.101.0"},
        "categories": ["Other", "Debuggers", "Programming Languages", "Snippets", "AI", "Chat"],
        "keywords": ["modding", "games", "bepinex", "tmodloader", "fabric", "ue4ss", "reshade", "skse", "fal", "comfyui", "agents"],
        "main": "./dist/extension.js",
        "activationEvents": activation,
        "capabilities": {"untrustedWorkspaces": {"supported": "limited", "description": "Running ump commands, agents, games and scripts needs a trusted workspace. Browsing views and schemas works everywhere.",
                                                 "restrictedConfigurations": ["universalModder.umpPath", "universalModder.pythonPath", "universalModder.toolkitPath", "universalModder.wslDistro", "universalModder.agent.cli", "universalModder.agent.extraArgs"]},
                         "virtualWorkspaces": {"supported": False, "description": "ump runs local tools on local files."}},
        "extensionKind": ["workspace"],
        "contributes": contributes,
    })
    for k in ("main_", "keywords_", "author"):
        pkg.pop(k, None)
    return pkg


if __name__ == "__main__":
    path = ROOT / "package.json"
    existing = json.loads(path.read_text()) if path.exists() else {}
    pkg = build(existing)
    path.write_text(json.dumps(pkg, indent=2) + "\n")
    print(f"package.json: {len(pkg['contributes']['commands'])} commands, {len(pkg['contributes']['configuration']['properties'])} settings, "
          f"{len(pkg['contributes']['languageModelTools'])} LM tools")
