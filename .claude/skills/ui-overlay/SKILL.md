---
name: ui-overlay
description: Add in-game UI to a mod - settings menus, debug panels, HUD elements, inspectors and overlays. Covers choosing between the game's own UI system and a Dear ImGui overlay; loader-provided UI (REFramework, UE4SS, ScriptHookV, BepInEx/MelonLoader, tModLoader); Unity UGUI, IMGUI and TextMeshPro; Unreal UMG; ImGui through ReShade add-ons or a graphics-API hook (D3D9/11/12, Vulkan, OpenGL); input capture, DPI and resolution scaling, config persistence and testing with screenshots. Use when a mod needs a menu, a config screen, a HUD element, a debug window, or an overlay drawn over the game.
---

# In-game UI and overlays

Every non-trivial mod ends up needing UI: a settings screen, a debug panel to tune values live, a HUD element
for a new mechanic. Choose the cheapest layer that looks right for the job:

| Need | Best layer |
|---|---|
| Player-facing UI that should look like the game | the **game's own UI system** (via the loader) |
| Dev/debug panel, live tuning, inspectors | **Dear ImGui** (often already provided by the loader) |
| Mod settings | the loader's config UI if one exists (BepInEx ConfigurationManager, Mod Config Menu, tModLoader `ModConfig`), else one of the above |

Prior art: `knowledge/techniques/an-in-game-settings-menu-in-an-il2cpp-unity-game-clone-the-g.md` and the
Mewgenics ImGui panel note (`ump kb search imgui`).

## 1. Loader-provided UI first
- **REFramework** (RE Engine): ImGui built in; Lua `re.on_draw_ui` / `imgui.*`.
- **UE4SS** (Unreal): Lua/C++ mods, and a GUI with a live object viewer; ImGui tabs in C++ mods.
- **ScriptHookV** (GTA V): native drawing calls for menus; NativeUI/LemonUI-style libraries.
- **tModLoader:** `UIState`/`ModSystem.UpdateUI`, `ModConfig` for settings (auto-generated screen).
- **SKSE:** Scaleform/SWF menus, or ImGui-based frameworks (e.g. SKSE Menu Framework) where available.
- **BepInEx/MelonLoader (Unity):** see below; a config manager plugin gives a free settings screen.

## 2. Unity
- **IMGUI (`OnGUI`)**: quickest for debug panels, works on Mono and IL2CPP, looks like a dev tool. Scale
  with `GUI.matrix` for high resolutions.
- **UGUI:** for player-facing UI, **clone an existing game panel** (instantiate a prefab or GameObject
  you find with UnityExplorer) and change its text and handlers. It inherits the game's fonts, colours and
  scaling. Building UGUI from scratch is slow and looks foreign.
- **TextMeshPro:** reuse the game's `TMP_FontAsset`s so text matches and supports its glyph set.
- IL2CPP: UI types need interop classes; registering your own MonoBehaviours needs `ClassInjector`. See the
  Unity playbook.

## 3. Unreal
- Prefer UE4SS. For UMG, a mod pak with your widget blueprint (made in the matching engine version), spawned
  from a Lua or Blueprint mod. Match the engine version exactly.

## 4. ImGui overlay without a loader (native games)
- **ReShade add-on** is the safest route: ReShade already hooks D3D9/10/11/12, Vulkan and OpenGL, handles
  present and resize, and add-ons get an ImGui overlay callback. Build against the ReShade version you
  ship with (`reshade::register_overlay`).
- **Own hook** (kiero/UniversalHookX-style, MinHook on `Present`/`ResizeBuffers` or
  `vkQueuePresentKHR`): only when ReShade can't be used. Handle device resets and resizes, or the overlay
  crashes on alt-tab.
- Never hook graphics APIs in games with anti-cheat (hard rules).

## 5. Input, scaling, persistence
- **Input capture:** when your UI is open, stop the game reading mouse and keyboard (the loader's input
  block, ImGui's `WantCaptureMouse`/`WantCaptureKeyboard`, or swallowing `WndProc` messages). Release the
  cursor lock; restore it on close.
- **Toggle key:** pick one the game doesn't use (check its bindings), make it configurable, log it at
  startup.
- **Scaling:** scale fonts and layout by the window's client height (e.g. base 1080p), and handle DPI so
  menus aren't tiny on 4K.
- **Persistence:** save settings in the loader's config system or a small JSON next to the mod. Never in the
  game's own save files.

## 6. Verify
Open the UI in a scripted scene (game-automation: toggle key via `ump win drive`), screenshot at two
resolutions, click every control, change a setting, restart the game and check it persisted. Check the log
for exceptions on open and close.

## Field note
Write which UI layer worked, how input capture was done, and gotchas (resize crashes, font fallbacks, focus
issues).
