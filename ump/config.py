"""Persistent, per-user UMP settings.

    ump config list
    ump config get fal.quality
    ump config set fal.quality high
    ump config set tools.confirmRun true
    ump config unset fal.quality
    ump config path --json
"""
from __future__ import annotations

import json

from ump.common import data_dir, die, emit


def config_path():
    return data_dir() / "config.json"


def load_config() -> dict:
    path = config_path()
    if not path.exists():
        return {}
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        die(f"invalid config at {path}: {exc}")
    if not isinstance(value, dict):
        die(f"config at {path} must contain a JSON object")
    return value


def save_config(value: dict) -> None:
    path = config_path()
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def _parse(value: str):
    try:
        return json.loads(value.lower() if value.lower() in ("true", "false", "null") else value)
    except json.JSONDecodeError:
        return value


def main_list(args):
    value = load_config()
    if args.json:
        emit(value, True)
    else:
        for key in sorted(value):
            print(f"{key}={json.dumps(value[key], ensure_ascii=False)}")


def main_get(args):
    value = load_config()
    if args.key not in value:
        die(f"unknown config key: {args.key}")
    emit(value[args.key], args.json)


def main_set(args):
    value = load_config()
    value[args.key] = _parse(args.value)
    save_config(value)
    print(f"set {args.key}")


def main_unset(args):
    value = load_config()
    if args.key not in value:
        die(f"unknown config key: {args.key}")
    del value[args.key]
    save_config(value)
    print(f"unset {args.key}")


def main_path(args):
    emit(str(config_path()), args.json)


def register(sub):
    import argparse
    p = sub.add_parser("config", help="manage persistent UMP settings", description=__doc__,
                       formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = p.add_subparsers(dest="cmd", metavar="<cmd>")

    listing = commands.add_parser("list", help="show every setting")
    listing.add_argument("--json", action="store_true")
    listing.set_defaults(func=main_list)

    get = commands.add_parser("get", help="get one setting")
    get.add_argument("key")
    get.add_argument("--json", action="store_true")
    get.set_defaults(func=main_get)

    setp = commands.add_parser("set", help="set one setting")
    setp.add_argument("key")
    setp.add_argument("value")
    setp.set_defaults(func=main_set)

    unset = commands.add_parser("unset", help="remove one setting")
    unset.add_argument("key")
    unset.set_defaults(func=main_unset)

    path = commands.add_parser("path", help="print the config file path")
    path.add_argument("--json", action="store_true")
    path.set_defaults(func=main_path)
