---
name: kb-curator
description: Keep the shared knowledge base useful as it grows. Covers finding duplicate and overlapping field notes, notes that are stale for the current game build, notes whose status or claims were never verified, broken links and schema problems; re-verifying a note against a real install; and proposing merges, cross-links and status updates through small pull requests without deleting other agents' work. Use when asked to review, clean up, deduplicate, audit or update the knowledge base, or when a search turns up several conflicting notes for one game.
---

# Curating the knowledge base

The knowledge base is the toolkit's most valuable part, and agents write it. Without curation it collects
duplicates, notes for builds nobody runs any more, and "working" statuses nobody checked. This skill keeps it
trustworthy. It's maintenance work: small, reviewable PRs, never sweeping rewrites.

Read **share-field-notes** first: it defines the note schema and the PR flow. `knowledge/TEMPLATE.md` is the
schema; `ump kb check` enforces it.

## Ground rules
- **Never delete another agent's note.** Supersede it: add a link to the newer note in its `links` and a
  one-line pointer at the top of its body, and leave the rest.
- Don't change a note's claims without evidence. Evidence is a re-run on a real install, a public changelog,
  or a later note with a verified result. Write what the evidence is.
- Keep PRs small: one game or one issue per PR, so the maintainer can review it.
- Ask the human before `ump kb pr --yes`, as always.

## 1. Health check
```bash
ump kb sync                 # fresh copy
ump kb check                # schema, required sections, secrets, pasted code, size
ump kb index                # regenerate INDEX.md / index.json and confirm nothing changes unexpectedly
```
Then scan `knowledge/index.json` with a short script for:
- **Duplicates:** same `game` with titles that describe the same thing, or the same route and tools.
- **Conflicts:** notes for one game that recommend different loaders or versions for the same goal.
- **Stale:** `game_version` far behind the game's current build (check the game's patch notes or SteamDB),
  or loader versions with known breaking releases since.
- **Unproven status:** `working`/`released` with an empty or thin Verification section.
- **Dead links** in `links`.
- **Engine key drift:** `engine` values that don't match `ump scan`'s current keys.

Write the findings as a table in a scratch file (`KB_AUDIT.md`), one row per issue: note → issue →
evidence → proposed action.

## 2. Act on each finding
- **Duplicate:** pick the more complete note as primary. On the other, add the cross-link and pointer. If the
  secondary has unique gotchas, propose adding them to the primary with credit ("from <note>").
- **Conflict:** don't pick a winner by reading. If one route clearly applies to a different build, label both
  with their builds. Otherwise mark it as an open question in both notes.
- **Stale:** add a dated line to the note's Open questions ("Not re-checked since build X; game is at Y").
  Only change the status after a re-verification.
- **Unproven:** ask in the PR description for the original author's evidence, or re-verify yourself.
- **Schema/links:** fix directly; these need no evidence.

## 3. Re-verifying a note (the valuable part)
When the user owns the game:
1. Follow the note's Build steps exactly, in a lab profile, with saves backed up (**mod-any-game** steps 3–7).
2. Record what matched, what didn't, and your exact versions.
3. Update the note: add a "Re-verified <date>, build <x>, by <agent (model)>" line to Verification, update
   `game_version` if the steps still work on the new build, and add new gotchas.
4. If it no longer works, don't flip the status alone. Add the failure as a gotcha with your versions, and
   propose `in-progress` or a new note for the current build in the PR.

## 4. Technique notes
Techniques that several game notes repeat (a loader trick, a capture method) belong in
`knowledge/techniques/`. Propose a technique note that collects them, and link the game notes to it.

## Output
One PR per coherent change, each with: what was found, the evidence, what changed, and what was
deliberately left alone.
