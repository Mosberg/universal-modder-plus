---
name: local-assets
description: Generate mod assets on the user's own GPU instead of a paid API. Covers images and sprites, textures, image-to-3D models, sound effects, music, voice lines and in-game text through a local ComfyUI server (`ump comfy`) and a local OpenAI-compatible LLM server (LM Studio, Ollama, llama.cpp), with manifests so every file can be traced and made again. Use when the user has no fal key, wants zero per-asset cost, wants to work offline, or asks for ComfyUI, LM Studio, Ollama or "local" generation.
---

# Local assets: the fal pipeline on your own GPU

The **fal-assets** skill is the default because one key covers every kind of asset. Locally, each kind of
asset needs its own model and workflow, so the work is mostly setup: find out what the user already runs,
wrap it once as a repeatable command, then use it like `ump fal`. After that, generation costs nothing per
asset.

Run this inside the **mod-any-game** loop at step 6 (assets). Everything after generation (cutout, fit,
palettes, 3D → sprite frames) is the same **asset-pipeline** skill.

## 0. Inventory first (ask, don't install)
- **ComfyUI:** run `ump comfy status`. It shows whether the server is up and which checkpoints it can load.
  Ask the user for the folder of their exported workflows. Many users already have 3D, audio or video
  graphs.
- **LLM server:** `curl -s http://127.0.0.1:1234/v1/models` (LM Studio), `http://127.0.0.1:11434/api/tags`
  (Ollama), or the port they name. Note which models are loaded.
- **GPU and VRAM:** `nvidia-smi` (or Task Manager). VRAM decides which 3D and audio models are realistic.
  Write it in MODLOG.md.
- **Never download multi-GB models or custom nodes without asking.** Say the size, the source and the
  license first.

Record what exists in MODLOG.md as a table: asset kind → local tool → workflow file → tested yes/no.

## 1. Images and sprites (built in)
```bash
ump comfy image "a rusty scrap drone enemy, side view, 16-bit pixel art" --name drone --sprite
ump comfy run workflows/flux_sprite_api.json --set 6.text="a blue mana potion" --set 3.seed:=42 --name potion
```
- `image` uses ComfyUI's default SD 1.5/SDXL graph. For Flux, LoRAs, ControlNet or img2img, build the graph in
  ComfyUI, then **Workflow → Export (API)** and use `ump comfy run`.
- **Title the nodes you will change** (e.g. `prompt`, `seed`, `ref_image`), so `--set prompt.text=...`
  survives edits to the graph better than node ids do.
- **Consistency:** fix the seed, keep one style LoRA per mod, and pass the game's own sprite as a reference
  image (IP-Adapter or a Flux Redux/Kontext graph) for matching palette and outline.
- Every run appends to `assets/gen/comfy_manifest.jsonl` (workflow, seed, files). Keep the workflow JSON
  next to the mod, so the asset can be made again.

## 2. Everything else goes through `ump comfy run`
`ump comfy run` accepts *any* API-format workflow. The kit has no local recipe for these, so you use a graph
the user already has or one they agree to install:

| Asset | Typical local options (check what's installed) | Then |
|---|---|---|
| 3D model from a concept image | Hunyuan3D 2.x or TRELLIS node packs | GLB → `ump render3d --preset <camera>` |
| Seamless texture / PBR maps | SDXL/Flux with a tiling node, a normal/height-from-image node | `ump sprite` / engine import |
| Sound effects | Stable Audio Open, MMAudio | ffmpeg to the game's format (see audio-banks) |
| Music | ACE-Step or Stable Audio Open graphs | loop points with ffmpeg, loudness-match |
| Voice lines | a local TTS (Kokoro, F5-TTS, Piper, or the user's own voice tool) | trim silence, match sample rate |
| Short video (trailer inserts) | Wan or LTX-Video graphs | `ump video compile` |

- Make each one a **saved command** in MODLOG.md, e.g.
  `ump comfy run workflows/hunyuan3d_api.json --set image.image=concept.png --name drone3d`. Then it is as
  repeatable as a `ump fal` recipe.
- Outputs that aren't images (GLB, WAV, MP4) land where the save node writes them. If `ump comfy run` doesn't
  collect them, copy them from ComfyUI's `output/` folder into `assets/gen/` and write a manifest line by
  hand (workflow, seed, file).
- **Voice cloning:** only the user's own voice, or a voice whose owner agreed. Never clone a game's voice
  actor.

## 3. Text with a local LLM
For item names, flavour text, dialogue, quest lines and translations (see the **localization** skill):
```bash
curl -s http://127.0.0.1:1234/v1/chat/completions -H "Content-Type: application/json" \
  -d '{"model":"<loaded model>","temperature":0.7,"messages":[{"role":"system","content":"You write Terraria item tooltips: max 2 lines, 40 chars each, no emoji."},{"role":"user","content":"A homing missile launcher"}]}'
```
- Put the game's style rules in the system prompt: length limits, tone, banned characters, the game's own
  terms (paste a few real tooltips as examples).
- Ask for JSON when the output feeds a file (`"response_format":{"type":"json_object"}` where supported),
  then validate it before writing game data.
- Log prompt, model and output to `assets/gen/llm_manifest.jsonl`.

## 4. Quality gates (local models drift more)
- Look at every asset at the game's real size, not the generation size. Use a contact sheet:
  `ump video contact` for frames, or a quick Pillow grid.
- Generate 4–8 candidates and pick, rather than rerolling one at a time.
- Audio: check the peak and loudness against a game file (`ffmpeg -i x.wav -af ebur128 -f null -`).
- If a local result is unusable after three tries (the circuit breaker), say so and offer fal for that one
  asset with its price from `ump fal price <endpoint>`. Don't switch silently.

## 5. Licenses and credit
Model licenses differ (some forbid commercial use or cap revenue). Record each model's license in MODLOG.md,
and credit the models in the mod's README the same way fal assets are credited (see **publish-mod**).

## Field note
Add which local models and workflows worked for which asset kind, VRAM used, and time per asset to the
note's Assets section. Put workflow gotchas (node versions, missing custom nodes) in Gotchas.
