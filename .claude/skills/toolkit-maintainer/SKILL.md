---
name: toolkit-maintainer
description: Maintain and extend Universal Modder Plus itself with minimal, tested changes.
---

# Toolkit Maintainer

Use this loop for changes to the UMP toolkit:

1. Inspect `ump/cli.py`, `ump/common.py`, tests, and the relevant command module.
2. Preserve safety boundaries: no anti-cheat bypass, DRM bypass, or online cheating.
3. Add or change one command surface, not a scatter of unrelated aliases.
4. Add argparse coverage and a focused pytest case.
5. Update `README.md`, the VS Code catalog, and matching `.agents/.claude` skill copies.
6. Run `uv run --with pytest pytest -q tests`, `uv run python -m ump doctor --json`, and the VS Code typecheck/build.
7. Regenerate the knowledge index for durable maintenance lessons.
