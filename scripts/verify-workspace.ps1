$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
uv run --with pytest pytest -q tests
uv run python -m ump doctor --json
uv run python -m ump kb check --index
Push-Location vscode
npm run typecheck
npm run build
Pop-Location
