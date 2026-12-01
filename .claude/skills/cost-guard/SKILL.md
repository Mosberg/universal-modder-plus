---
name: cost-guard
description: Keep a modding session's spend visible and under a budget the user sets. Covers asking for a budget up front, pricing fal (or Sprixen/Voidless) calls before batches, cheap placeholders until the vertical slice works, quality settings by final on-screen size, totalling spend from the generation manifests, keeping agent token use down (scaled screenshots, MODLOG discipline, when not to use multi-agent mode), local alternatives, and a spend summary at the end. Use at the start of any mod that will generate assets or run long, when the user mentions a budget or cost, or before any batch, 3D, music or video generation.
---

# Cost guard: know what the mod costs before it costs it

Two meters run during a mod: **paid generation** (fal and other APIs) and **agent tokens**. Neither is large
per step, and both add up across rerolls, 3D models, music and long sessions. This skill makes the cost a
decision the user takes, not a surprise.

## 0. At intake
- Ask for a budget in money for generation ("$5 for assets?") and a rough session size. Write both at the
  top of MODLOG.md under **Budget**.
- If the user has a local GPU setup, offer the **local-assets** skill for anything it can do. It costs
  nothing per asset.

## 1. Price before you generate
```bash
ump fal price fal-ai/<endpoint>     # current unit price for one endpoint
```
Or the fal MCP's `get_pricing`. Then write an estimate in MODLOG.md before any batch:
`10 sprites × $0.05 (medium) = $0.50; 1 model3d ≈ $0.xx; 3 SFX ≈ $0.0x`.
- Prices change. Always use the live price, not one from a note or memory.
- **Ask before** anything over the remaining budget, and before every 3D, music or video call if the budget
  is tight. These are the expensive ones.
- Sprixen and Voidless use their own credits: `ump sprixen credits`, `ump voidless credits`.

## 2. Spend where it shows
- **Placeholders until the slice works.** Coloured rectangles or one cheap image per item until the vertical
  slice is proven in game (**mod-any-game** step 5). Art for a feature that gets cut is wasted money.
- **Quality by final size.** A sprite that ends up 32×32 doesn't need the high-quality setting:
  `--quality medium` or `low`. Spend on what fills the screen (bosses, key art, the thumbnail).
- **Batch candidates, then pick**, rather than rerolling one at a time with tweaks between. Fewer round trips,
  same cost per image, less token use.
- **Reuse:** one concept → 3D → many renders (`ump render3d`) is cheaper than generating every angle.
- **Check before rerolling:** most bad results are prompt or reference problems. Fix those first.

## 3. Total the spend
Every `ump fal` call writes a line to `fal_manifest.jsonl` (endpoint, inputs, request id, seed, files). Count
calls per endpoint and multiply by the current price to keep a running total:
```bash
python -c "import json,collections;c=collections.Counter(json.loads(l)['endpoint'] for l in open('assets/gen/fal_manifest.jsonl'));print(c)"
```
(Check a manifest line first; use whatever key holds the endpoint.) Calls made through the fal MCP aren't in
that file, so add them to MODLOG.md as you make them. fal's dashboard has the authoritative usage.

## 4. Keep token use down
- **Screenshots:** look at `--scale 0.33` copies (game-automation), and only when the answer isn't in the log.
- **MODLOG.md** is the memory. Write facts there instead of re-reading big files or re-running scans after
  a context compaction.
- **Decompiles:** grep for names, then read the one class you need. Never read whole decompile folders.
- **Multi-agent mode** (orchestrator + workers) uses several times the tokens of one agent. Use it for
  multi-day mods with clearly parallel work, not for a single item.
- **Circuit breaker:** three identical failures → stop. Loops are the most expensive thing an agent does.
- Between projects, the user can disable the plugin so its skill descriptions don't sit in every session.

## 5. Close out
At the end (or when the budget is 80% used), post a short summary: generation spend by kind, what's left,
anything you skipped to stay within budget. Add the totals to the field note's "Cost and time" section.
