---
name: localization
description: Translate a game or a mod into another language, or fix a bad translation. Covers finding the game's text (string tables, Unity I2 Localization and TextAssets, Unreal .locres, Ren'Py tl folders, RPG Maker JSON, GameMaker, Bethesda STRINGS, plain JSON/CSV/XML), runtime translation with XUnity.AutoTranslator, extracting to a translation sheet, translating with a local or hosted LLM using a glossary and placeholder protection, length limits, fonts and missing glyphs, encoding, reinjection, review and shipping a translation patch. Use when the user wants a game or mod in their language, a fan translation, better localization, or to extract or reinject game text.
---

# Localization: get the text out, translate it well, put it back

Translation mods fail in three places: finding all the text, keeping the game's formatting codes intact, and
fonts that lack the target language's letters. The translating itself is the easy part.

## 0. Rules
- Ship a **translation patch** (your translated strings plus a patcher or loader mod), never the game's
  original text files or archives.
- Check whether an official or community translation exists first. Don't duplicate an active fan project;
  offer to contribute to it.

## 1. Find the text
| Engine / sign | Where text lives | Tools |
|---|---|---|
| Unity | `I2Languages` asset, TextAssets (JSON/CSV/XML), ScriptableObjects, hard-coded strings in code | AssetRipper/UABEA to find; **XUnity.AutoTranslator** (BepInEx/MelonLoader) for runtime replacement |
| Unreal | `Content/Localization/Game/<lang>/Game.locres` inside paks | FModel to find; UnrealLocres to convert to/from CSV; mod pak to ship |
| Ren'Py | `game/tl/<lang>/` | Ren'Py's own "generate translations" |
| RPG Maker MV/MZ | `www/data/*.json` / `data/*.json` | JSON editing; translation plugins |
| GameMaker | `data.win` strings | UndertaleModTool |
| Bethesda | `.STRINGS`/`.DLSTRINGS`/`.ILSTRINGS` | xTranslator |
| Godot | `.translation`/CSV/PO inside the PCK | GDRE Tools to extract |
| Anything | loose JSON/CSV/XML/INI | a script |

If text is hard-coded in code, patch the string-returning methods (Harmony) or use runtime translation
(XUnity.AutoTranslator captures and replaces text from UI components).

## 2. Extract to one sheet
Write every string to `translation.csv` (or `.po`): `id, source, context, max_length, target, status`.
- `context` is where it appears (menu, item name, dialogue speaker): translators need it.
- `max_length` from the UI: the box width in characters, or the original length × a factor you test.
- Keep IDs stable so the sheet survives game updates (see **patch-day**).

## 3. Protect formatting
Before translating, replace every code with a token and restore it afterwards. Then check that each
row's token count matches:
- `{0}`, `{playerName}`, `%s`, `%d`, `\n`, `<color=#ff0>…</color>`, `[b]…[/b]`, `\c[2]` (RPG Maker),
  `{{…}}`, Ren'Py `[name]`, sprite/icon tags.
- A row whose tokens don't match fails the build. Broken codes crash some games.

## 4. Translate
- **Glossary first:** item, skill, place and character names decided once (`glossary.csv`) and passed to
  every request. Keep the game's established names where an official translation exists in another medium.
- **With an LLM** (local via LM Studio/Ollama, see **local-assets**, or hosted): send batches of 20–50 rows
  as JSON with context, max length, glossary and tone notes ("medieval, formal", "kid-friendly"). Ask for
  JSON back with the same IDs; validate tokens and lengths, and resend failures.
- Keep the source language's register (formal/informal address, e.g. Danish "du" vs "De", German "du/Sie").
- **Plural and gender:** use the game's plural system if it has one; otherwise rephrase to avoid it.
- Mark each row `machine`, `reviewed` or `final`.

## 5. Fonts and encoding
- Check every target character exists in the game's fonts (Nordic æ ø å are usually fine; CJK, Cyrillic,
  Arabic, Thai often aren't). Render a test string in game.
- Missing glyphs: add a fallback font (TextMeshPro fallback font assets, the engine's font override, a
  bitmap font with the extra glyphs). Use a font whose license allows redistribution.
- Right-to-left scripts need shaping and reversal support; check that the engine or mod handles it before
  promising Arabic or Hebrew.
- Save files in the encoding the game reads (usually UTF-8, sometimes with or without a BOM; older games may
  need a code page).

## 6. Reinject and verify
- Build the game's format from the sheet (back to `.locres`, JSON, `.STRINGS`) or load it at runtime through
  the loader.
- Verify in game: a scripted tour of menus, dialogue and item tooltips, screenshotted. Look for overflow,
  clipped text, untranslated strings and broken formatting codes. Search the screenshots or a text dump for
  leftover source-language strings.
- Have a native speaker review at least menus and the first hour. Machine translation is a draft.

## Publish
Ship the translation patch with install steps, credit translators and reviewers, and say which parts were
machine-translated and which were reviewed.
