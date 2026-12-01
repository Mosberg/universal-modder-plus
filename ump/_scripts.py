"""Shared loader for stdlib tools under scripts/ exposed by passthrough CLI groups."""
from __future__ import annotations

import argparse
import importlib.util
import os
import sys
from pathlib import Path
from types import ModuleType


def script_path(filename: str) -> Path | None:
    env = os.environ.get(f"UMP_{Path(filename).stem.upper()}")
    candidates = [Path(env)] if env else []
    here = Path(__file__).resolve()
    candidates += [here.parents[1] / "scripts" / filename, here.parent / "_ext" / filename]
    return next((candidate for candidate in candidates if candidate.is_file()), None)


def load_script(filename: str) -> ModuleType:
    path = script_path(filename)
    if path is None:
        sys.exit(f"ump: {filename} not found (set UMP_{Path(filename).stem.upper()}, or run ump from a clone)")
    spec = importlib.util.spec_from_file_location(Path(filename).stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PASSTHROUGH: dict[str, tuple[str, str]] = {}


def run_passthrough(group: str, rest: list[str]) -> None:
    filename, doc = PASSTHROUGH[group]
    tool = load_script(filename)
    if not rest or rest[0] in ("-h", "--help"):
        print(doc)
        tool.build_parser().print_help()
        sys.exit(0 if rest else 1)
    sys.exit(tool.main(rest))


def register_passthrough(sub, group: str, filename: str, help_: str, doc: str) -> None:
    PASSTHROUGH[group] = (filename, doc)

    def run(args) -> None:
        run_passthrough(group, list(args.rest or []))

    parser = sub.add_parser(
        group,
        help=help_,
        description=doc,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        add_help=False,
    )
    parser.add_argument("rest", nargs=argparse.REMAINDER)
    parser.set_defaults(func=run)
