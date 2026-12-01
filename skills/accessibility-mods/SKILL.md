---
name: accessibility-mods
description: Make a game more playable for people with disabilities. Covers colour-vision filters and palette fixes, UI and text scaling, readable fonts, subtitles and captions for unsubtitled dialogue and important sounds, input remapping, hold-to-toggle and one-handed layouts, screen-reader output for menus, reduced flashing, shake and motion blur, and assist options such as slower game speed. Use when the user asks for accessibility, colourblind support, bigger text, subtitles, captions, remapping, one-handed play, screen-reader support, photosensitivity or motion-sickness fixes, or "make this game easier to play".
---

# Accessibility mods

Accessibility mods are some of the most useful mods there are, and the least controversial. Start from the
person, not the feature list: ask which barrier they hit (can't tell two colours apart, text too small, can't
hear cues, can't hold a button, motion sickness) and fix that one first.

Run the **mod-any-game** loop as usual. Most of these are small loader or overlay mods.

## 1. Look for built-in or existing fixes first
- The game's own settings (often hidden in an ini or config file).
- Platform tools: **Steam Input** (remap any controller or keyboard layout, add toggles, per game),
  Windows Color Filters, Windows Magnifier, Xbox Adaptive Controller. These need no mod at all.
- Existing community mods (Nexus/Thunderstore/Workshop search "accessibility", "colorblind", "subtitles").

## 2. Vision
- **Colour vision:** if the game uses colour alone to tell things apart (teams, rarity, enemy telegraphs),
  the best fix changes **those colours** (or adds a shape/icon/outline) in the data or the UI, not a
  full-screen filter. A full-screen daltonization filter (a ReShade shader) is the fallback; it shifts
  everything.
- **Text and UI size:** scale the UI root (Unity `CanvasScaler.scaleFactor`, UE DPI curve in an ini, the
  loader's UI scale) or raise font sizes per text component. Check that nothing gets clipped.
- **Readable fonts:** swap to a clearer font with the same glyph coverage; keep it as an option.
- **High contrast:** stronger outlines on interactables, darker panels behind text.
- **Screen reader:** send menu focus changes and important text to the user's screen reader with the
  Tolk library (NVDA, JAWS, SAPI), or SAPI/OneCore TTS directly. Hook the game's menu selection changes,
  not the pixels.

## 3. Hearing
- **Subtitles where missing:** hook the dialogue system (the function that plays a voice line usually has the
  line's ID), and show the text from the game's own string tables (see **localization** for finding them).
  Show the speaker's name.
- **Captions for important sounds:** hook the sound-play call (see **audio-banks** for event names) and show
  short captions ("[footsteps behind]", "[alarm]") or a direction indicator for gameplay-critical cues.
- **Visual alternatives** for audio-only cues (a flash at the screen edge when a telegraph sound plays).

## 4. Motor
- **Remapping:** use Steam Input first. If in-game remapping is missing or broken, patch the input binding
  table through the loader.
- **Hold → toggle**, mash → hold, and one-button alternatives for QTEs.
- **One-handed layouts:** remap everything to one side of the keyboard or one controller half.
- **Timing assists:** a game-speed slider (Unity `Time.timeScale`, the engine's equivalent) for
  single-player games, longer input windows, auto-aim assist in single-player only.

## 5. Photosensitivity and motion
- Turn off or reduce screen flashes, camera shake, motion blur, chromatic aberration, head bob and
  film grain. These are usually post-process settings or a few constants in the camera code.
- Add an FOV slider; narrow FOV causes motion sickness for many people.
- Cap flash frequency for effects you can't remove (no more than 3 flashes per second is the common
  guideline).

## 6. Verify with the person it's for
Test in a scripted scene (screenshots at the user's real resolution and size), then ask the person to
play. Their feedback is the oracle here. Make every change an option with a sensible default, so one mod
helps more people.

## Publish
Describe exactly which barriers it addresses in the README, with before/after screenshots. Tag it
"accessibility" on the mod site. Credit testers who want credit.
