"""Dump every `ump` group, command and option as JSON, by building the same argparse tree `ump` builds.

    python ump_catalog.py [toolkit_root]  > catalog.json

Used by the Universal Modder Plus VS Code extension to render a form for any ump command, so new CLI features
appear in the UI without an extension update. Reads only; runs no command.
"""
import argparse
import importlib
import json
import sys

if len(sys.argv) > 1:
    sys.path.insert(0, sys.argv[1])

from ump import __version__  # noqa: E402
from ump.cli import GROUPS  # noqa: E402


def _arg(a: argparse.Action) -> dict | None:
    if isinstance(a, (argparse._HelpAction, argparse._VersionAction, argparse._SubParsersAction)):
        return None
    kind = "flag" if isinstance(a, (argparse._StoreTrueAction, argparse._StoreFalseAction)) else \
        "count" if isinstance(a, argparse._CountAction) else \
        "list" if isinstance(a, argparse._AppendAction) or a.nargs in ("*", "+") else "value"
    default = a.default if isinstance(a.default, (str, int, float, bool)) or a.default is None else str(a.default)
    return {
        "dest": a.dest,
        "flags": list(a.option_strings),
        "positional": not a.option_strings,
        "kind": kind,
        "required": bool(a.required) if a.option_strings else a.nargs not in ("?", "*"),
        "nargs": a.nargs if isinstance(a.nargs, (int, str)) or a.nargs is None else str(a.nargs),
        "choices": [str(c) for c in a.choices] if a.choices else None,
        "default": default,
        "type": getattr(a.type, "__name__", None) if a.type else None,
        "help": (a.help or "").replace("%(default)s", str(a.default)) if a.help != argparse.SUPPRESS else "",
        "metavar": a.metavar if isinstance(a.metavar, str) else None,
    }


def _parser(p: argparse.ArgumentParser) -> dict:
    out = {"description": p.description or "", "usage": p.format_usage().strip(), "args": [], "commands": {}}
    for a in p._actions:
        if isinstance(a, argparse._SubParsersAction):
            helps = {c.dest: c.help for c in a._choices_actions}
            for name, sp in a.choices.items():
                d = _parser(sp)
                d["help"] = helps.get(name, "")
                out["commands"][name] = d
        else:
            x = _arg(a)
            if x:
                out["args"].append(x)
    return out


def main():
    ap = argparse.ArgumentParser(prog="ump")
    sub = ap.add_subparsers(dest="group")
    loaded, failed = [], {}
    for g in GROUPS:
        try:
            importlib.import_module(f"ump.{g}").register(sub)
            loaded.append(g)
        except Exception as e:  # one broken group must not hide the others
            failed[g] = f"{e.__class__.__name__}: {e}"
    groups = {}
    for a in ap._actions:
        if isinstance(a, argparse._SubParsersAction):
            helps = {c.dest: c.help for c in a._choices_actions}
            for name, sp in a.choices.items():
                d = _parser(sp)
                d["help"] = helps.get(name, "")
                groups[name] = d
    json.dump({"version": __version__, "groups": groups, "failed": failed}, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
