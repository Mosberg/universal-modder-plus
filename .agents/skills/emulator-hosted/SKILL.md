---
name: emulator-hosted
description: Mod and test retro console games inside an emulator. Covers the user's own ROM dumps, Lua scripting in mGBA and BizHawk, reading and writing RAM, memory maps and symbols from decomp projects, save states as the lab backup, scripted input and screenshots for testing, a socket bridge from the emulator to an outside agent, ROM hacks built from decompilations (pokeemerald-expansion, pokered and similar), IPS/BPS patches, and console graphics limits (tiles, 4bpp palettes). Use when the game runs in an emulator (GBA, GB/GBC, NES, SNES, Genesis, N64, PS1, DS), the user is building a ROM hack or decomp-based hack, or wants an agent or bot to see and drive an emulated game.
---

# Emulator-hosted games: the emulator is the lab

With a console game, the emulator gives you what PC games make hard: exact save states, full memory access,
frame-perfect input and scripting. Use them. The PC-side tools (`ump win launch/shot/drive`) still work on
the emulator window, but the emulator's own scripting is usually better.

See `skills/mod-any-game/references/engines/retro-decomp.md` for starting a decompilation. This skill is for
working with an existing decomp or a ROM. The field note's `platform` is `emulator`; the `route` is usually
`decomp-recomp`, `emulator` or `data`.

## 0. Rules
- **Only ROMs the user dumped from cartridges or discs they own.** Never download ROMs or BIOS files, and
  never ship them. Ship patches (IPS/BPS/xdelta) or source changes to a decomp.
- Keep the clean base ROM's hash (SHA-1) in MODLOG.md. Decomp builds usually verify against it.

## 1. Pick the emulator
| Need | Emulator |
|---|---|
| GBA / GB, accurate, Lua scripting, sockets | mGBA (0.10+ has the scripting API) |
| Many systems, Lua, TAS tools, memory/ram watch | BizHawk |
| Broad compatibility, shaders, netplay | RetroArch (less scriptable) |
| DS | melonDS / DeSmuME (DeSmuME has Lua) |

## 2. Memory and symbols
- With a **decomp**, the build writes a symbol map (`pokeemerald.map`, `.sym` files). Use it: look up
  `gSaveBlock1Ptr`, `gPlayerParty`, `gMain` and similar by name instead of hunting addresses.
- Without one, find addresses with the emulator's RAM search (change a value in game, filter), then
  confirm by writing to it. Write them in MODLOG.md with the ROM hash; addresses change between versions and
  languages.
- GBA memory regions: EWRAM `0x02000000`, IWRAM `0x03000000`, I/O `0x04000000`, palette `0x05000000`,
  VRAM `0x06000000`, OAM `0x07000000`, ROM `0x08000000`.

## 3. Scripting (mGBA example)
Load scripts through mGBA's **Tools → Scripting** window (or the command-line script option if your build
has one).
```lua
callbacks:add("frame", function()
  local hp = emu:read16(0x02024284 + 0x56)   -- example: an address from the .map file
  if emu:currentFrame() % 60 == 0 then console:log("hp=" .. hp) end
end)
```
- Read/write: `emu:read8/16/32`, `emu:write8/16/32`. Input: `emu:addKey`/`emu:clearKey` (or set keys for
  N frames). Screenshots: `emu:screenshot(path)`. Save states: `emu:saveStateSlot(n)` /
  `emu:loadStateSlot(n)`.
- **Socket bridge:** mGBA's scripting has `socket` support. Open a TCP server on `127.0.0.1` and accept JSON
  lines (`observe`, `press A 10`, `state load 1`). An outside Python agent (or an RL loop, see
  **game-sim-rl**) can then play without pixels, the same pattern as the game-automation JSON bridge.
- BizHawk: `memory.read_u16_le`, `joypad.set`, `client.screenshot`, `savestate.load`, `emu.frameadvance()`.

## 4. The lab: save states
- Save states replace backups and test worlds: make a state right before the thing you're testing, and every
  test starts from it. Keep a `states/` folder named by purpose (`before-gym1.ss1`).
- States are tied to the ROM build. After rebuilding a decomp hack, old states may break if RAM layout
  changed. Keep in-game saves (`.sav`) as the durable fallback.

## 5. Decomp-based hacks
- Build with the project's toolchain (devkitARM/agbcc, `make`), and check the build matches the base ROM
  hash before your changes (the project's `compare` target, where it has one).
- Commit each working change; test each in the emulator with a script that loads a state, does the action
  and screenshots the result.
- Use the project's existing data formats (JSON/`.h` tables, maps edited in Porymap). Don't patch the
  built ROM by hand.

## 6. Graphics limits
- GBA tiles are 8×8; most sprites use **4bpp: 16 colours per palette, colour 0 transparent**. Backgrounds
  share palette slots.
- Generate art larger (fal-assets/local-assets), then `ump sprite` with nearest-neighbour fit to the frame
  size and a fixed palette. Then **check the result has ≤15 colours plus transparency** and convert with
  the project's tool (e.g. `gbagfx`) or an indexed-PNG step. Reuse existing palettes where the slots are
  shared.
- GB/GBC: 2bpp (4 shades), and GBC palettes of 4 colours.

## 7. Verify and ship
- Scripted test runs in the emulator, screenshots looked at, plus a full playthrough of the changed part on
  an accurate emulator. Test on real hardware via a flash cart if the user has one.
- Ship a BPS patch against the clean ROM (Flips) or the decomp source, never the ROM.
