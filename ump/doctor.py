"""Diagnose the local UMP toolchain without exposing secrets.

    ump doctor
    ump doctor --json
    ump doctor --strict
"""
from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

from ump import __version__
from ump.common import data_dir, is_wsl, ps_exe


def _find(name: str) -> str | None:
    return shutil.which(name)


def _fal_key_present() -> bool:
    if os.environ.get("FAL_KEY", "").strip():
        return True
    if (data_dir() / "fal-key").exists():
        return True
    return (Path.home() / ".secrets" / "fal-key").exists()


def checks() -> list[dict]:
    return [
        {"name": "python", "required": True, "ok": sys.version_info >= (3, 10),
         "detail": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"},
        {"name": "uv", "required": True, "ok": _find("uv") is not None,
         "detail": _find("uv") or "not found"},
        {"name": "git", "required": True, "ok": _find("git") is not None,
         "detail": _find("git") or "not found"},
        {"name": "ffmpeg", "required": False, "ok": _find("ffmpeg") is not None,
         "detail": _find("ffmpeg") or "not found"},
        {"name": "blender", "required": False, "ok": _find("blender") is not None,
         "detail": _find("blender") or "not found (render3d disabled)"},
        {"name": "fal-key", "required": False, "ok": _fal_key_present(),
         "detail": "configured" if _fal_key_present() else "not configured"},
        {"name": "powershell", "required": False,
         "ok": _find("powershell") is not None or _find("pwsh") is not None or is_wsl(),
         "detail": ps_exe()},
    ]


def main_doctor(args):
    report = {"version": __version__, "platform": sys.platform, "checks": checks()}
    required_failures = [check for check in report["checks"] if check["required"] and not check["ok"]]
    recommended_failures = [check for check in report["checks"] if not check["required"] and not check["ok"]]
    report["ready"] = not required_failures
    report["strict_ready"] = not required_failures and not recommended_failures

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"Universal Modder Plus {__version__}")
        for check in report["checks"]:
            mark = "PASS" if check["ok"] else ("FAIL" if check["required"] else "WARN")
            print(f"{mark}  {check['name']:12} {check['detail']}")
        print("READY" if report["ready"] else "NOT READY")

    if args.strict and not report["strict_ready"]:
        raise SystemExit(1)
    if required_failures:
        raise SystemExit(1)


def register(sub):
    import argparse
    p = sub.add_parser("doctor", help="diagnose the local UMP toolchain", description=__doc__,
                       formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--json", action="store_true", help="print machine-readable JSON")
    p.add_argument("--strict", action="store_true", help="fail on missing recommended tools")
    p.set_defaults(func=main_doctor)
