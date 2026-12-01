---
name: audio-banks
description: Find, decode, replace and repack a game's sound and music. Covers identifying the audio middleware (FMOD, Wwise, CRI ADX2, Miles, XACT, engine-native Unity/Unreal/Godot audio, loose files), listening to the original sounds, mapping events to files, making replacement audio that matches format, length, loudness and loop points, and putting it back through a loader, a loose-file override or a rebuilt bank of the same version. Use when a mod needs new or changed sound effects, music or voice lines, or the user asks to extract, replace or add game audio.
---

# Game audio: find it, hear it, replace it

New sounds are easy to make (the **fal-assets** or **local-assets** skills). Getting the game to play them
is the hard part: most games pack audio into middleware banks with event tables, IDs and version-locked
formats. Work out the cheapest way in before generating anything.

Prior art in the knowledge base:
- `knowledge/techniques/wwise-soundbank-hirc-and-wschema.md`
- `knowledge/techniques/wwise-soundbank-versions-and-open-toolchain.md`
- `knowledge/techniques/frostbite-bundle-chunk-ebx-and-ealayer3.md`

Run `ump kb search "<game> audio"` and `ump kb search wwise` / `fmod` first.

## 0. Rules
- Extracted game audio stays private, like decompiles. Ship only your own audio, or a patcher that runs on the
  user's install.
- Back up every bank or archive before rebuilding it (`ump backup create`).
- Voice lines: no cloning of the game's actors. Use the user's voice, a consenting person, or a stock/TTS
  voice.

## 1. Identify the middleware
Look in the install (`ump scan` lists files; search by extension):

| Sign | Middleware | Usual tools |
|---|---|---|
| `.bank`, `fmod.dll`/`fmodstudio.dll` | FMOD Studio (banks hold FSB5 audio) | vgmstream to listen; FMOD Studio **of the same version** to rebuild; python-fsb5 to unpack |
| `.bnk`, `.wem`, `.pck`, `AkSoundEngine*` | Wwise | wwiser (event/ID map), vgmstream, ww2ogg; Wwise Authoring of a matching version to make `.wem` |
| `.acb`/`.awb`, `.hca`, `.adx`, `.cpk` | CRI ADX2 | vgmstream, SonicAudioTools / CriPakTools |
| `.xwb`/`.xsb`/`.xgs` | XACT (XNA, older games) | vgmstream, XNA-era unpackers |
| `mss*.dll`, `.bik`-era games | Miles Sound System | vgmstream; often loose files |
| `.assets`/bundles with AudioClip | Unity built-in | AssetRipper/UABEA to export; a BepInEx plugin to swap clips at runtime |
| `.pak`/`.utoc` with SoundWave | Unreal built-in (or Wwise inside UE) | FModel to browse; replacement via a mod pak (see unreal.md) |
| `.ogg`/`.wav`/`.mp3` loose | engine-native | replace with same name/format (in a copy or via override folder) |

## 2. Map what plays when
- Listen with vgmstream (`vgmstream-cli -o out.wav in.wem`, or its foobar2000/Audacity plugins) and write
  a table: event or cue name → file/ID → duration → loop? → used where.
- Wwise: wwiser turns `.bnk` into a readable event → sound tree, so you can find "Play_Weapon_Fire" and the
  `.wem` IDs under it.
- FMOD: event names live in the strings bank (`Master.strings.bank`). The FMOD API logs or a hook on
  `EventDescription` can show which events fire in play.
- Unity: hook `AudioSource.Play`/`PlayOneShot` in a BepInEx plugin and log clip names during a test scene.

## 3. Pick the cheapest replacement route
1. **Loader or loose override:** tModLoader `SoundStyle`, a BepInEx plugin that swaps `AudioClip`s at load,
   UE4SS/mod pak overrides, REFramework, Bethesda loose files. No bank rebuild needed.
2. **Add new sounds next to the game's:** your mod plays its own files with its own audio code (the loader's
   audio API or a small bundled player). Best for *new* weapons and items.
3. **Rebuild a bank:** only when the game only plays from banks. Use the same middleware version the game
   ships (read it from the DLL's version info or the bank header). A newer authoring tool makes banks the
   game rejects or crashes on.
4. **In-place same-size patch** of a bank entry: last resort. Keep the encoded size within the original, and
   prove it with a round trip (unpack → repack unchanged → byte-identical).

## 4. Make replacement audio that fits
- Match **sample rate, channels and codec** of the original (e.g. 48 kHz mono Vorbis). Convert with
  ffmpeg, then encode with the middleware's own tool when it needs one (`.wem`, FSB).
- Match **loudness**: measure the original with `ffmpeg -i orig.wav -af ebur128 -f null -` and normalize
  yours to the same integrated loudness and true peak (`-af loudnorm=I=..:TP=..`).
- Match **length and loop points** for music and ambience. Keep loop sample markers or the game's loop
  metadata; a click at the loop point means the loop isn't sample-exact.
- Trim leading silence on SFX; the game expects the hit on the first frame.

## 5. Verify in game
Build a test scene (game-automation) that fires each replaced event. Record with `ump win record` (it
captures only the game's audio) and listen to the recording, not your source file. Check the game's log for
missing-event or bank-load errors.

## Field note
Write the middleware and exact version, the event → ID mapping method, the tool versions that rebuilt banks
successfully, and format gotchas.
