"""`ump mod new` scaffolds a working starting point for each loader, with no template tokens left behind."""
import json
import re

import pytest

from ump import mod

ALL = sorted(mod.templates())


def test_expected_templates_exist():
    assert {"bepinex5", "bepinex6-il2cpp", "melonloader", "tmodloader", "fabric", "ue4ss-lua", "skse",
            "reshade-addon", "proxy-dll"} <= set(ALL)


@pytest.mark.parametrize("name", ALL)
def test_scaffold_fills_every_token(tmp_path, name):
    out, written, nxt = mod.new(name, "HomingRockets", str(tmp_path), author="Mosberg", game=r"C:\Games\Foo")
    assert out == tmp_path / "HomingRockets"
    assert (out / "MODLOG.md").exists() and (out / ".gitignore").exists()
    assert json.loads((out / ".ump-mod").read_text())["template"] == name
    for p in out.rglob("*"):
        assert "__ModName__" not in p.name and "__pkg_path__" not in str(p)
        if p.is_file():
            text = p.read_text(encoding="utf-8")
            assert not re.search(r"\{\{\w+\}\}|__ModName__|__mod_id__", text), f"token left in {p}"
    assert nxt and not any("__ModName__" in s for s in nxt)


def test_managed_templates_get_the_bridge(tmp_path):
    for name in ("bepinex5", "bepinex6-il2cpp", "melonloader", "tmodloader"):
        out, _, _ = mod.new(name, "Foo", str(tmp_path / name))
        bridge = out / "AgentBridge.cs"
        assert bridge.exists() and "namespace Foo" in bridge.read_text()


def test_fabric_package_path(tmp_path):
    out, _, _ = mod.new("fabric", "HomingRockets", str(tmp_path), package="dk.mosberg.homing")
    assert (out / "src/main/java/dk/mosberg/homing/HomingRockets.java").exists()
    assert '"main": ["dk.mosberg.homing.HomingRockets"]' in (out / "src/main/resources/fabric.mod.json").read_text()


def test_existing_journal_is_kept(tmp_path):
    (tmp_path / "Foo").mkdir()
    (tmp_path / "Foo" / "MODLOG.md").write_text("my notes\n")
    mod.new("ue4ss-lua", "Foo", str(tmp_path), force=True)
    assert (tmp_path / "Foo" / "MODLOG.md").read_text() == "my notes\n"


@pytest.mark.parametrize("bad", ["1Mod", "my mod", "x", "a-b"])
def test_bad_names_are_refused(tmp_path, bad):
    with pytest.raises(SystemExit):
        mod.new("bepinex5", bad, str(tmp_path))
