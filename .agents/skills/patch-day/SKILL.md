---
name: patch-day
description: Get the user's own mod working again after the game, the loader or the engine updated. Covers detecting the update (Steam build ids, exe versions), keeping the old decompile, diffing old and new code to find moved or renamed targets, re-checking every Harmony/Mixin target and signature scan, updating the loader first, re-running the mod's oracle tests, and shipping a version-tagged release. Use when the user says a game update broke their mod, a loader update broke it, or asks to make a mod compatible with the latest version. For porting someone else's old mod across many versions or to another loader, use port-a-mod instead.
---

# Patch day: the game updated, the mod broke

A game update moves code under your patches. Most breakage is mechanical: a renamed method, a changed
signature, a moved address, a loader that hasn't caught up. Find the exact differences instead of rereading
the whole game.

**port-a-mod** is for faithfully porting an existing mod (often someone else's) across big version gaps.
This skill is the routine case: your mod, one update.

## 0. Before the next update (set this up once)
- Keep the **decompile of the version that works** in a folder named by build:
  `~/<game>-decomp/<buildid>/`. Private, outside the repo, as always.
- Write the supported game build and loader version in the mod's README and in MODLOG.md.
- Keep **one test per patch** (a scripted scene, a GameTest, a log line that proves the patch ran). The
  **game-automation** skill builds these. Without them, patch day is guesswork.
- In mod code, look patch targets up **by name and signature, fail loudly**: log "patch X: target not
  found" and disable that feature, instead of crashing the game.

## 1. Find what changed
- **Game build:** Steam `steamapps/appmanifest_<appid>.acf` → `buildid`; the exe's file version
  (`(Get-Item Game.exe).VersionInfo`); the game's patch notes. Write old → new in MODLOG.md.
- **Loader:** did the community loader release an update for this game version? Check its releases page.
  Often the fix is just updating the loader, so do that **first**, then retest before touching your code.
- **Back up** saves and the mod folder (`ump backup create`).

## 2. Diff old and new
- **.NET/Mono:** decompile the new build to `~/<game>-decomp/<newbuild>/` with the same `ilspycmd`
  version and settings. Then
  `git diff --no-index --stat old/ new/` to see which files changed, and diff only the classes your mod
  touches.
- **IL2CPP:** rerun Cpp2IL/Il2CppDumper on the new build and diff the dumped signatures. Delete the loader's
  generated interop assemblies so they regenerate.
- **Java:** remap the new jar and diff the classes your mixins target.
- **Native:** in Ghidra, use **Version Tracking** (or BinDiff) between the old and new exe to carry function
  names over, then re-derive each signature scan or static address. Test every pattern for exactly one
  match.
- **Data mods:** diff the game's data files (or the tool's dump of them) for changed IDs, new fields and
  renamed keys.

## 3. Re-check every target
Make a table in MODLOG.md, one row per patch: target → still exists? → signature same? → behaviour same?
→ fixed how.
- Renamed or moved: update the target.
- Signature changed: update the patch's parameters. Check the meaning of each argument, not just the type.
- Logic changed under you (the game now does part of what your mod did, or does it differently): decide
  with the user whether the feature still makes sense.
- Gone: find where the behaviour moved, or retire the feature and say so in the changelog.

## 4. Prove it
- Run every per-patch test and the mod's full test scene in the real game.
- Check the log for "target not found" lines, warnings from the loader, and new exceptions.
- Play the vertical slice once by hand-equivalent script, start to finish.

## 5. Release
- Bump the mod version, state the supported game build and loader version, and keep the previous release
  available for users who haven't updated (or are on a beta branch).
- Run `ump publish check` as always (**publish-mod**).

## Field note
Add a short "Update <old build> → <new build>" section to the mod's field note, or a new note if the route
changed: what broke, how it was found (which diff), and the fix. Update `game_version` in the front matter.
