---
name: crash-triage
description: Find out why a modded game crashes, hangs, closes silently or won't load the mod, and map it back to the responsible patch or file. Covers where every loader and engine writes its logs, Windows Event Viewer and WER crash dumps, reading .NET, IL2CPP, Unreal, Unity, Java and native stack traces, Harmony and Mixin patch failures, mapping a native crash offset to a function, bisecting mods and changes, and turning the finding into a fix and a gotcha. Use when the game crashes or freezes after a mod change, the mod silently doesn't load, or the agent hits the same failure twice.
---

# Crash triage: from "it closed" to the line that did it

A crash is information. Before changing anything, collect the evidence, form one hypothesis, and test it with
the smallest possible change. This skill is what step 7 of **mod-any-game** does when the oracle says no.
The circuit breaker still applies: three identical failures → stop, write down what you know, change approach
or ask.

## 1. Collect evidence (in this order)
1. **The loader's log**, newest first:

| Loader / engine | Log |
|---|---|
| BepInEx | `BepInEx/LogOutput.log` (+ `ErrorLog.log` on BepInEx 6) |
| MelonLoader | `MelonLoader/Latest.log` |
| tModLoader | `tModLoader-Logs/client.log` (+ `Launch.log`) |
| UE4SS | `UE4SS.log` next to the exe's `Win64` folder |
| Unreal | `<Project>/Saved/Logs/<Project>.log`, crashes in `Saved/Crashes/` |
| Unity | `%USERPROFILE%/AppData/LocalLow/<company>/<product>/Player.log` (and `Player-prev.log`); crash folders under `%TEMP%/<company>/<product>/Crashes` |
| Minecraft | `logs/latest.log`, `crash-reports/` |
| SKSE / F4SE | `Documents/My Games/<game>/SKSE/` (+ Crash Logger output if installed) |
| REFramework | `re2_framework_log.txt`-style file next to the exe |
| SMAPI | `%APPDATA%/StardewValley/ErrorLogs/SMAPI-latest.txt` |

2. **Windows Event Viewer** → Windows Logs → Application, "Application Error" at the crash time. It gives
   the **faulting module** and **offset**. From PowerShell:
   `Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000} -MaxEvents 5 | fl`
3. **Crash dumps:** WER local dumps in `%LOCALAPPDATA%\CrashDumps` (if enabled), the engine's own crash
   folder, or capture one with Sysinternals ProcDump (`procdump -e -ma -x <dumpfolder> Game.exe`). Ask
   before changing WER registry settings.
4. **What changed** since the last good run: `git log`/`git diff` in the mod repo, `ump backup diff` on the
   game folder, new loader or game version (`appmanifest_<appid>.acf` → `buildid`).

Write all of it to MODLOG.md under a "Crash <n>" heading before guessing.

## 2. Read the trace
- **Managed (.NET/Mono):** the first frame in *your* namespace is the lead. `NullReferenceException` in a
  Harmony postfix usually means `__instance` or a field isn't set yet at that point of the game's lifecycle.
  `MissingMethodException`/`TypeLoadException` means you built against a different game or loader version.
- **Harmony:** "Patching exception" names the target. Check the method still exists with that exact
  signature (overloads, generics, renamed in an update). Transpiler failures: dump the IL before and after
  (`HarmonyFileLog`, `Harmony.DEBUG = true`) and check your opcode matches (see
  `knowledge/techniques/harmonyx-transpiler-branch-detection-opcode-equality.md`).
- **IL2CPP:** methods stripped from the build, generic instantiations that don't exist, or interop
  assemblies out of date after a game update (delete BepInEx's `interop`/`unhollowed` folder to regenerate).
- **Java/Mixin:** "Mixin apply failed" names the target and the injection point. Check mappings and the
  target's current bytecode with `javap -c`.
- **Native:** the faulting module + offset. If the module is the game exe, open it in Ghidra/IDA at
  `image base + offset` to find the function. If it's your DLL, use your PDB (`x64dbg` or WinDbg
  `!analyze -v` on the dump). Common causes: wrong signature-scan hit after an update, calling convention,
  wrong struct offset, hooking a function mid-instruction, threading (touching game state off the main
  thread).
- **Hangs (no crash):** take a dump while hung, then look at the main thread's stack. Typical causes are
  waiting on something from the main thread (I/O, a socket, ffmpeg), or a deadlock between your thread and
  the game's.
- **Silent "mod not loaded":** the loader's log says why (wrong framework target, missing dependency,
  wrong folder, blocked DLL from the internet: Properties → Unblock).

## 3. Bisect
When the trace doesn't point to one cause:
- **Across mods:** disable half the mods (the loader's own enable list, or a lab profile), repeat the
  repro, and narrow down.
- **Across your changes:** `git bisect` on the mod repo with the repro as the test.
- **Across patches inside one mod:** a config flag per patch, so you can turn them off one at a time without
  rebuilding.

Make the repro **scripted** (game-automation): launch, load the test save, do the action. A crash you can't
reproduce on demand isn't triaged yet.

## 4. Fix, then prove
- Make the smallest change that addresses the hypothesis. Run the repro three times; a fix that worked once
  might be timing.
- Add a guard where the cause was a lifecycle or version assumption (null checks with a log line, a
  version check at load that disables the patch with a clear message).
- Restore saves from the backup if the crash happened mid-write.

## Field note
Every crash you understood is a gotcha: **symptom** (exact log line or Event Viewer entry) → **cause** →
**fix**. Include the exact versions, because most crashes are version-specific.
