---
name: mod-safety-audit
description: Check third-party modding tools, loaders, proxy DLLs, Cheat Engine tables, scripts and other people's mods before they run on the user's PC. Covers trusted sources, matching official release hashes, Authenticode signatures, VirusTotal hash lookups, Microsoft Defender scans, inspecting .NET mods for network, process and file-system calls, spotting persistence and bundled adware, and keeping antivirus exclusions narrow. Use before installing or running anything downloaded for a mod, when the user found a tool on a forum, Discord or video description, or when a download looks off (renamed exe, password-protected archive, "disable your antivirus").
---

# Mod safety audit: check before it runs

Modding means running other people's code with the user's privileges: loaders that inject, proxy DLLs the
game loads automatically, decompilers, debuggers, scripts. Viral "mod downloads" and fake tool sites are a
common way malware spreads. Spend five minutes here before step 3 of **mod-any-game** installs anything.

## Red flags: stop and tell the user
- The instructions say to **disable antivirus** or add the whole drive or Downloads to exclusions.
- A **password-protected archive** with the password in the description (it hides the content from
  scanners).
- An installer where you expected a zip of DLLs, or an `.exe` renamed to look like something else
  (`readme.txt.exe`, `.scr`, `.lnk` files in a mod).
- The download comes from a link shortener, a file host or a lookalike domain instead of the project's
  GitHub, Nexus, Thunderstore, mod.io or official site. Lookalike sites exist for this toolkit too: the only
  official source is `github.com/Mosberg/universal-modder-plus`.
- A "mod" that needs admin rights, installs a service or scheduled task, or asks for account logins.

## 1. Source
- Get loaders and tools **only from their official repository or site** (BepInEx, MelonLoader, UE4SS,
  tModLoader via Steam, SKSE, ScriptHookV, Ghidra, Cheat Engine, etc.). Record the URL and version in
  MODLOG.md.
- For other people's mods: prefer the mod's page on Nexus/Thunderstore/Workshop/mod.io or its source
  repository. Check that the author and the upload date make sense.

## 2. Identity
```powershell
Get-FileHash .\file.zip -Algorithm SHA256
Get-AuthenticodeSignature .\tool.exe | Format-List Status, SignerCertificate
```
- Compare the hash with the one published on the release page (when the project publishes one).
- A signed binary should be signed by the project's expected publisher. Unsigned is normal for many mod
  tools; a signature from an unrelated company is not.

## 3. Reputation and scanning
- Look up the **hash** on VirusTotal (search by hash; don't upload the user's private files without asking).
  A few generic "HackTool"/"RiskWare" hits are normal for injectors and Cheat Engine. Named trojan or
  stealer families are not.
- Scan with Microsoft Defender:
  `& "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" -Scan -ScanType 3 -File "<path>"`
- Unpack archives into an **empty, separate folder** and list the content before running anything. Check
  that what's inside matches what the release page says.

## 4. Look inside (code you can read)
- **.NET mods/plugins:** open in ILSpy (`ilspycmd`) and search for `Process.Start`, `WebClient`,
  `HttpClient`, `Socket`, `Registry`, `Assembly.Load(byte[])`, Base64 blobs, `Environment.GetFolderPath`
  pointed at browser or wallet folders, and obfuscation. A gameplay mod rarely needs network access.
- **Scripts** (`.ps1`, `.bat`, `.py`, Lua): read them. Look for downloads (`iwr`, `curl`, `Invoke-Expression`
  of remote content), encoded commands (`-enc`), and writes outside the game folder.
- **Native DLLs:** check the imports (`dumpbin /imports` or a PE viewer). Networking and crypto imports in a
  proxy DLL that only needs to load a mod are suspicious.
- **Cheat Engine tables (`.CT`):** they can contain Lua. Read the Lua before opening; CE asks before running
  table Lua, so answer no until it's read.

## 5. Contain and install
- Install into a **copy** of the game or a lab profile when the loader allows it, and back up first.
- If a scanner falsely flags a known tool, add an exclusion for **that one folder only**, with the user's OK,
  and note it in MODLOG.md so it can be removed later. Never disable real-time protection.
- Decline bundled offers in installers (Cheat Engine's installer has carried adware offers in the past; the
  portable/zip builds avoid them where available).
- Injection-heavy work (debuggers, Frida, lots of unknown DLLs) is safer under a separate Windows user
  account or on a test PC.

## 6. Record
Write a short audit line per item in MODLOG.md: name, version, source URL, SHA-256, signature, scan result,
anything inspected. If something was rejected, say why. That's a useful gotcha for the field note too.
