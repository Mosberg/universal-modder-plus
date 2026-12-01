---
kind: technique
title: "UMP toolchain diagnostics, config, and completions"
tags: [ump, diagnostics, configuration, shell-completion, verification]
date: 2026-12-01
agents: ["Copilot"]
humans: []
links: []
---

# UMP toolchain diagnostics, config, and completions

## Scope

Use the `ump doctor`, `ump config`, and `ump completions` commands to make a toolkit install reproducible and diagnosable.

## Setup checks

- `ump doctor --json` reports machine-readable Python, uv, Git, FFmpeg, Blender, fal-key, and PowerShell availability.
- Required failures exit non-zero. `--strict` also fails for missing optional or recommended tools.
- `ump doctor` never prints key values or other secret material.

## Persistent settings

- `UMP_HOME/config.json` stores per-user settings; `UMP_HOME` overrides the default `~/.universal-modder-plus` directory.
- Use `ump config set <key> <json-or-string>` for typed values. `true`, `false`, and `null` become JSON values; other JSON values are parsed; plain text remains a string.
- Use `ump config get`, `list`, `unset`, and `path` for scripts and agents.

## Shell completion

- Bash: `ump completions bash > ump-completion.bash`
- PowerShell: `ump completions powershell > UmpCompletion.ps1`
- Generated completion data covers top-level command groups and their subcommands.

## Verification

Run `scripts/verify-workspace.sh` (or the PowerShell equivalent) before publishing toolkit changes.
