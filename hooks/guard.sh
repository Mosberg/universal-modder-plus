#!/usr/bin/env bash
# PreToolUse hook: universal-modder-plus's safety and publish guards (ump/guard.py). Reads the event on stdin.
# Arg 1: the toolkit root. Fails open: if no Python is found, the call goes ahead.
root="${1:-${CLAUDE_PLUGIN_ROOT:-${CLAUDE_PROJECT_DIR:-}}}"
[ -n "$root" ] && command -v cygpath >/dev/null 2>&1 && root="$(cygpath -u "$root")"
[ -n "$root" ] && [ -f "$root/ump/guard.py" ] || exit 0
export PYTHONPATH="$root${PYTHONPATH:+:$PYTHONPATH}"
# Windows: python3 can be the Microsoft Store stub, so test that each candidate really runs
for py in python3 python "py -3"; do
  if $py -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >/dev/null 2>&1; then
    exec $py -m ump.guard
  fi
done
exit 0
