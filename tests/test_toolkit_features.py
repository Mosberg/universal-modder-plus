"""Tests for the UMP toolkit maintenance and setup surface."""
import argparse
import json

import pytest

from ump import completions, config, doctor


def test_config_round_trip(tmp_path, monkeypatch):
    monkeypatch.setenv("UMP_HOME", str(tmp_path))
    assert config.load_config() == {}
    config.save_config({"fal.quality": "high", "tools.confirmRun": True})
    assert config.load_config() == {"fal.quality": "high", "tools.confirmRun": True}
    assert config.config_path() == tmp_path / "config.json"


def test_config_set_uses_json_values(tmp_path, monkeypatch):
    monkeypatch.setenv("UMP_HOME", str(tmp_path))
    args = argparse.Namespace(key="tools.confirmRun", value="true")
    config.main_set(args)
    assert config.load_config()["tools.confirmRun"] is True


def test_config_get_rejects_unknown(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("UMP_HOME", str(tmp_path))
    with pytest.raises(SystemExit):
        config.main_get(argparse.Namespace(key="missing", json=False))
    assert "unknown config key" in capsys.readouterr().err


def test_doctor_json_has_required_and_optional_checks(capsys):
    doctor.main_doctor(argparse.Namespace(json=True, strict=False))
    report = json.loads(capsys.readouterr().out)
    assert report["version"]
    assert report["checks"]
    assert any(check["required"] for check in report["checks"])


def test_bash_completion_contains_groups_and_subcommands():
    bash = completions.bash_completion()
    assert "complete -F _ump_complete ump" in bash
    assert "config" in bash and "doctor" in bash and "completions" in bash


def test_powershell_completion_contains_subcommand_map():
    ps = completions.powershell_completion()
    assert "Register-ArgumentCompleter -Native -CommandName ump" in ps
    assert "'config' =" in ps
    assert "'doctor' =" in ps
