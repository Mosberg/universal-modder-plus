#!/usr/bin/env bash
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
uv run --with pytest pytest -q tests
uv run python -m ump doctor --json
uv run python -m ump kb check --index
(cd vscode && npm run typecheck && npm run build)
