"""Safety and publish guards for agent tool calls (a Claude Code PreToolUse hook; see hooks/hooks.json).

The hard rules in skills/mod-any-game live in prose; this enforces the mechanical ones before a command runs:

  - kill by exact PID only: pkill, killall, `taskkill /IM`, `Stop-Process -Name` are denied (use `ump win kill <pid>`)
  - writes into a game install (steamapps/common, Epic Games, XboxGames, GOG Games) ask first: back up, and
    installing a loader needs the user's yes
  - `ump win launch` / `ump win drive` ask first while an anti-cheat service is running
  - `git commit` / `git push` in a mod repo (MODLOG.md or .ump-mod at its root) run `ump publish check`
    and are denied on a failure (decompiled code, game files, keys)
  - `ump kb pr ... --yes` and `gh release create` ask first: publishing needs the human's OK

Reads the hook event as JSON on stdin and prints a PreToolUse decision as JSON (deny / ask) or nothing (allow).
Set UMP_GUARD=off to turn it off for a session, UMP_PUBLISH_GUARD=all to check every git repo, =off to skip it.
It fails open: a crash in the guard never blocks the agent.
"""
from __future__ import annotations

import io
import json
import os
import re
import shlex
import subprocess
import sys
from contextlib import redirect_stdout
from pathlib import Path

from ump.common import text_utf8

ANTI_CHEAT_PROCS = {
    "easyanticheat.exe": "EasyAntiCheat", "easyanticheat_eos.exe": "EasyAntiCheat (EOS)",
    "beservice.exe": "BattlEye", "beservice_x64.exe": "BattlEye", "vgc.exe": "Riot Vanguard",
    "eaanticheat.gameservice.exe": "EA Javelin", "faceitservice.exe": "FACEIT", "faceit.exe": "FACEIT",
    "mhyprot2.sys": "mhyprot", "acebase.exe": "ACE (Tencent)", "sguard64.exe": "ACE (Tencent)",
    "nprotect.exe": "nProtect GameGuard", "gamemon.des": "nProtect GameGuard", "xigncode3.exe": "XIGNCODE3",
}

GAME_DIRS = re.compile(r"(steamapps[\\/]+common|epic games|xboxgames|gog games|gog galaxy[\\/]+games)[\\/]+[^\\/]+",
                       re.IGNORECASE)
WRITE_CMD = re.compile(r"(^|[\s;&|(])(cp|mv|copy|xcopy|robocopy|move|copy-item|move-item|set-content|out-file|"
                       r"new-item|remove-item|rm|del|tee|unzip|expand-archive|7z)\b", re.IGNORECASE)

PID_ONLY = "Kill by exact PID only (hard rule): `ump win ps` to find it, then `ump win kill <pid>`."


def _deny(reason: str) -> dict:
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                   "permissionDecisionReason": reason}}


def _ask(reason: str) -> dict:
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask",
                                   "permissionDecisionReason": reason}}


def _split(cmd: str) -> list[list[str]]:
    """Split a shell line into simple commands (on ; && || | and newlines), each as tokens, lowercase."""
    out = []
    for part in re.split(r"\|\||&&|[;|\n]", cmd):
        try:
            toks = shlex.split(part, posix=True)
        except ValueError:
            toks = part.split()
        if toks:
            out.append([t.lower() for t in toks])
    return out


def check_kill(cmd: str) -> dict | None:
    for t in _split(cmd):
        name = Path(t[0]).name.removesuffix(".exe")
        if name in ("pkill", "killall"):
            return _deny(f"`{name}` matches by name and can hit your own shell or other apps. {PID_ONLY}")
        if name == "taskkill" and any(a in ("/im", "-im") for a in t[1:]):
            return _deny(f"`taskkill /IM` kills every process with that name. {PID_ONLY}")
        if name in ("stop-process", "kill", "spps") and any(a in ("-name", "-processname") for a in t[1:]):
            return _deny(f"`Stop-Process -Name` kills by name. {PID_ONLY}")
        if name == "wmic" and "delete" in t and "where" in t and "name" in " ".join(t):
            return _deny(f"`wmic ... where name=... delete` kills by name. {PID_ONLY}")
    return None


def running_anti_cheat() -> list[str]:
    """Anti-cheat services running now (Windows, or WSL through tasklist.exe); [] elsewhere."""
    exe = "tasklist" if os.name == "nt" else "tasklist.exe"
    try:
        out = subprocess.run([exe, "/fo", "csv", "/nh"], capture_output=True, timeout=10, **text_utf8()).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    found = set()
    for line in out.splitlines():
        name = line.split(",", 1)[0].strip('"').lower()
        if name in ANTI_CHEAT_PROCS:
            found.add(ANTI_CHEAT_PROCS[name])
    return sorted(found)


def check_drive(cmd: str, probe=running_anti_cheat) -> dict | None:
    for t in _split(cmd):
        if len(t) >= 3 and Path(t[0]).name in ("ump", "ump.cmd", "ump", "ump.cmd") and t[1] == "win" and t[2] in ("launch", "drive"):
            ac = probe()
            if ac:
                return _ask(f"Anti-cheat is running ({', '.join(ac)}). Driving or launching a protected game can get the "
                            "account banned; the hard rules allow only official offline modes. Close the protected "
                            "game/service first, or confirm this is a different, unprotected game.")
    return None


def check_game_write(cmd: str | None = None, path: str | None = None) -> dict | None:
    target = None
    if path and GAME_DIRS.search(path.replace("\\", "/")):
        target = path
    elif cmd and WRITE_CMD.search(cmd):
        m = GAME_DIRS.search(cmd.replace("\\", "/"))
        if m:
            target = m.group(0)
    if target:
        return _ask(f"This writes into a game install ({target}). Back up first (`ump backup create`, path in MODLOG.md); "
                    "installing a loader or proxy DLL needs the user's yes. Prefer a copy of the game or the loader's "
                    "mod folder.")
    return None


def check_publish_ask(cmd: str) -> dict | None:
    for t in _split(cmd):
        base = Path(t[0]).name
        if base in ("ump", "ump.cmd", "ump", "ump.cmd") and t[1:3] == ["kb", "pr"] and "--yes" in t:
            return _ask("Opening a knowledge-base pull request publishes the note. The human must have said OK.")
        if base in ("gh", "gh.exe") and t[1:3] == ["release", "create"]:
            return _ask("Creating a release publishes the mod. Ran `ump publish check`, and the human said OK?")
    return None


def _git_root(start: Path) -> Path | None:
    for d in (start, *start.parents):
        if (d / ".git").exists():
            return d
    return None


def _git_target(tokens: list[str], cwd: Path) -> Path:
    if "-C" in tokens:  # `git -C <path> commit`
        i = tokens.index("-C")
        if i + 1 < len(tokens) and (cwd / tokens[i + 1]).is_dir():
            return (cwd / tokens[i + 1]).resolve()
    return cwd


def check_git_publish(cmd: str, raw_cmd: str, cwd: str) -> dict | None:
    mode = os.environ.get("UMP_PUBLISH_GUARD", "mod").lower()
    if mode == "off":
        return None
    raw_parts = _split_raw(raw_cmd)
    for t, raw in zip(_split(cmd), raw_parts):
        if Path(t[0]).name.removesuffix(".exe") != "git":
            continue
        verbs = [a for a in t[1:] if not a.startswith("-")]
        if not verbs or verbs[0] not in ("commit", "push") and not ("-c" in t and len(verbs) > 1 and verbs[1] in ("commit", "push")):
            continue
        root = _git_root(_git_target(raw, Path(cwd)))
        if not root:
            return None
        if mode != "all" and not ((root / "MODLOG.md").exists() or (root / ".ump-mod").exists()):
            return None
        from ump.publish import check
        buf = io.StringIO()
        try:
            with redirect_stdout(buf):
                code = check(str(root))
        except SystemExit as e:
            code = e.code or 0
        fails = [l for l in buf.getvalue().splitlines() if l.startswith("FAIL ")]
        fails = [l for l in fails if not _ignored(root, l)]  # a gitignored .env is never committed
        if code and fails:
            fails = "\n".join(fails)
            return _deny(f"`ump publish check {root}` failed, so this commit/push could leak game files, decompiled code or "
                         f"keys:\n{fails}\nFix these (move decompiles outside the repo, add to .gitignore, remove keys), "
                         "then retry. UMP_PUBLISH_GUARD=off disables this check.")
    return None


def _ignored(root: Path, fail_line: str) -> bool:
    """True when the file a FAIL line names is gitignored (so the commit can't include it)."""
    for cand in re.findall(r"(?:: | in )(\S+)", fail_line):
        if (root / cand).exists():
            try:
                r = subprocess.run(["git", "-C", str(root), "check-ignore", "-q", cand], capture_output=True, timeout=10)
            except (OSError, subprocess.SubprocessError):
                return False
            return r.returncode == 0
    return False


def _split_raw(cmd: str) -> list[list[str]]:
    out = []
    for part in re.split(r"\|\||&&|[;|\n]", cmd):
        try:
            toks = shlex.split(part, posix=True)
        except ValueError:
            toks = part.split()
        if toks:
            out.append(toks)
    return out


def decide(event: dict, probe=running_anti_cheat) -> dict | None:
    if os.environ.get("UMP_GUARD", "").lower() == "off":
        return None
    tool = event.get("tool_name", "")
    ti = event.get("tool_input") or {}
    cwd = event.get("cwd") or os.getcwd()
    if tool in ("Write", "Edit", "MultiEdit", "NotebookEdit"):
        return check_game_write(path=ti.get("file_path") or ti.get("notebook_path") or "")
    if tool not in ("Bash", "PowerShell"):
        return None
    raw = ti.get("command") or ""
    low = raw.lower()
    for fn in (lambda: check_kill(low), lambda: check_publish_ask(low), lambda: check_drive(low, probe),
               lambda: check_game_write(cmd=raw), lambda: check_git_publish(low, raw, cwd)):
        r = fn()
        if r:
            return r
    return None


def main() -> int:
    try:
        event = json.load(sys.stdin)
        r = decide(event)
    except Exception as e:  # fail open: the guard must never wedge the agent
        print(f"ump guard: skipped ({e.__class__.__name__}: {e})", file=sys.stderr)
        return 0
    if r:
        print(json.dumps(r))
    return 0


if __name__ == "__main__":
    sys.exit(main())
