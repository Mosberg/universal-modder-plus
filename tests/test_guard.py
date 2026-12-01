"""The PreToolUse guard (ump/guard.py, wired in hooks/hooks.json) enforces the hard rules that can be checked
mechanically, and fails open on anything it doesn't understand."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

from ump import guard

ROOT = Path(__file__).resolve().parents[1]
NO_AC = lambda: []  # noqa: E731


def bash(cmd, cwd="/tmp"):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": cwd}


def decision(r):
    return r and r["hookSpecificOutput"]["permissionDecision"]


@pytest.mark.parametrize("cmd", [
    "pkill -f Terraria", "killall Game", "taskkill /F /IM Game.exe", "echo x && taskkill /im game.exe /f",
    "Stop-Process -Name Game -Force", "wmic process where name='game.exe' delete",
])
def test_kill_by_name_is_denied(cmd):
    assert decision(guard.decide(bash(cmd), probe=NO_AC)) == "deny"


@pytest.mark.parametrize("cmd", ["ump win kill 1234", "taskkill /PID 1234 /F", "Stop-Process -Id 1234", "ls -la",
                                 "git status", "python -m pytest"])
def test_ordinary_commands_pass(cmd):
    assert guard.decide(bash(cmd), probe=NO_AC) is None


def test_game_install_writes_ask():
    w = {"tool_name": "Write", "tool_input": {"file_path": r"C:\Program Files (x86)\Steam\steamapps\common\Foo\x.dll"}}
    assert decision(guard.decide(w, probe=NO_AC)) == "ask"
    cp = bash('cp mod.dll "/mnt/d/SteamLibrary/steamapps/common/Foo/BepInEx/plugins/"')
    assert decision(guard.decide(cp, probe=NO_AC)) == "ask"
    # reading a game folder is fine
    assert guard.decide(bash("ls /mnt/d/SteamLibrary/steamapps/common/Foo"), probe=NO_AC) is None
    assert guard.decide({"tool_name": "Write", "tool_input": {"file_path": "/home/me/mods/Foo/Plugin.cs"}}) is None


def test_driving_asks_while_anti_cheat_runs():
    assert decision(guard.decide(bash('ump win drive --proc Foo "key 0x1B"'), probe=lambda: ["BattlEye"])) == "ask"
    assert guard.decide(bash('ump win drive --proc Foo "key 0x1B"'), probe=NO_AC) is None


def test_publishing_asks():
    assert decision(guard.decide(bash("ump kb pr knowledge/games/foo/bar.md --yes"), probe=NO_AC)) == "ask"
    assert guard.decide(bash("ump kb pr knowledge/games/foo/bar.md"), probe=NO_AC) is None  # dry run
    assert decision(guard.decide(bash("gh release create v1 mod.zip"), probe=NO_AC)) == "ask"


def _repo(tmp_path, marker=True):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    if marker:
        (tmp_path / "MODLOG.md").write_text("# log\n")
    (tmp_path / "README.md").write_text("# mod\n")
    # built from parts, so this test file itself doesn't trip `ump publish check .` in CI
    (tmp_path / ".env").write_text("FAL_" + "KEY=" + "0123456789abcdef" * 2 + ":" + "0123456789abcdef" * 2 + "\n")
    return tmp_path


def test_commit_in_mod_repo_runs_publish_check(tmp_path, monkeypatch):
    monkeypatch.delenv("UMP_PUBLISH_GUARD", raising=False)
    repo = _repo(tmp_path)
    r = guard.decide(bash("git add -A && git commit -m wip", cwd=str(repo)), probe=NO_AC)
    assert decision(r) == "deny" and ".env" in r["hookSpecificOutput"]["permissionDecisionReason"]
    (repo / ".gitignore").write_text(".env\n")  # an ignored .env can't be committed
    assert guard.decide(bash("git commit -m wip", cwd=str(repo)), probe=NO_AC) is None


def test_commit_outside_mod_repos_is_left_alone(tmp_path, monkeypatch):
    monkeypatch.delenv("UMP_PUBLISH_GUARD", raising=False)
    repo = _repo(tmp_path, marker=False)
    assert guard.decide(bash("git commit -m wip", cwd=str(repo)), probe=NO_AC) is None
    monkeypatch.setenv("UMP_PUBLISH_GUARD", "all")
    assert decision(guard.decide(bash("git commit -m wip", cwd=str(repo)), probe=NO_AC)) == "deny"


def test_git_dash_c_targets_that_repo(tmp_path, monkeypatch):
    monkeypatch.delenv("UMP_PUBLISH_GUARD", raising=False)
    _repo(tmp_path / "mod")
    assert decision(guard.decide(bash("git -C mod push", cwd=str(tmp_path)), probe=NO_AC)) == "deny"


def test_off_switch(monkeypatch):
    monkeypatch.setenv("UMP_GUARD", "off")
    assert guard.decide(bash("pkill -f x"), probe=NO_AC) is None


def test_hook_entry_point_fails_open():
    run = lambda data: subprocess.run([sys.executable, "-m", "ump.guard"], input=data, capture_output=True,  # noqa: E731
                                      text=True, cwd=ROOT)
    bad = run("not json")
    assert bad.returncode == 0 and bad.stdout == ""
    out = run(json.dumps(bash("pkill -f x")))
    assert out.returncode == 0 and json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] == "deny"


def test_hooks_json_wires_the_guard():
    hooks = json.loads((ROOT / "hooks" / "hooks.json").read_text())["hooks"]
    cmds = [h["command"] for e in hooks["PreToolUse"] for h in e["hooks"]]
    assert any("hooks/guard.sh" in c for c in cmds)
    local = json.loads((ROOT / ".claude" / "settings.json").read_text())["hooks"]
    assert any("hooks/guard.sh" in h["command"] for e in local["PreToolUse"] for h in e["hooks"])
