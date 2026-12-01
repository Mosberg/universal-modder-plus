"""Start a mod from a working template: a minimal mod for one loader that builds, logs that it loaded, has a
test action (a key, a chat command or a panel button) and, where the runtime allows it, the agent bridge.

    ump mod templates                                         # list them
    ump mod new bepinex5 HomingRockets --game "C:\\Games\\Valheim" --author rasmus
    ump mod new tmodloader HomingRockets --dir "%USERPROFILE%\\Documents\\My Games\\Terraria\\tModLoader\\ModSources"
    ump mod new fabric HomingRockets --package dk.mosberg.homingrockets

Templates: bepinex5 (Unity Mono), bepinex6-il2cpp, melonloader, tmodloader, fabric (Minecraft),
ue4ss-lua (Unreal), skse (Skyrim SE/AE), reshade-addon (ImGui overlay), proxy-dll (native games, MinHook).
The new folder gets MODLOG.md (the journal), a .gitignore, and a .ump-mod marker that turns on the commit guard
(`ump publish check` before every git commit/push; see hooks/). Nothing is copied from the game: project files
point at the user's install through GameDir instead. Fill the `next` steps the command prints, then build the
vertical slice (skills/mod-any-game step 5).
"""
from __future__ import annotations

import json
import re
import shutil
import time
from pathlib import Path

from ump.common import die, to_posix

TEMPLATES = Path(__file__).parent / "templates"
SHARED = TEMPLATES / "_shared"
NAME_RX = re.compile(r"^[A-Za-z][A-Za-z0-9_]{1,63}$")
TEXT_SUFFIXES = {".cs", ".csproj", ".java", ".gradle", ".properties", ".json", ".lua", ".txt", ".md", ".cpp", ".h",
                 ".hpp", ".c", ".cmake", ".toml", ".yml", ".yaml", ".xml", ".ini", ""}


def templates() -> dict[str, dict]:
    out = {}
    for d in sorted(TEMPLATES.iterdir()):
        if d.is_dir() and not d.name.startswith("_") and (d / "template.json").exists():
            out[d.name] = json.loads((d / "template.json").read_text(encoding="utf-8"))
    return out


def _tokens(name: str, author: str, game: str, package: str | None) -> dict[str, str]:
    mod_id = re.sub(r"[^a-z0-9_]", "", re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower())
    author_id = re.sub(r"[^a-z0-9]", "", author.lower()) or "author"
    pkg = package or f"com.{author_id}.{mod_id.replace('_', '')}"
    if not re.fullmatch(r"[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)+", pkg):
        die(f"--package must look like com.example.mymod, got {pkg!r}")
    return {"{{ModName}}": name, "{{mod_id}}": mod_id, "{{Author}}": author, "{{author_id}}": author_id,
            "{{GameDir}}": game, "{{java_pkg}}": pkg, "{{Date}}": time.strftime("%Y-%m-%d"),
            "__ModName__": name, "__mod_id__": mod_id, "__pkg_path__": pkg.replace(".", "/")}


def _fill(text: str, tok: dict[str, str]) -> str:
    for k, v in tok.items():
        text = text.replace(k, v)
    return text


def _write(src: Path, dst: Path, tok: dict[str, str]):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.suffix.lower() in TEXT_SUFFIXES:
        dst.write_text(_fill(src.read_text(encoding="utf-8"), tok), encoding="utf-8", newline="\n")
    else:
        shutil.copyfile(src, dst)


def new(template: str, name: str, dest: str | None = None, author: str = "", game: str = "",
        package: str | None = None, force: bool = False) -> tuple[Path, list[str], list[str]]:
    all_t = templates()
    if template not in all_t:
        die(f"unknown template {template!r}; available: {', '.join(all_t)}")
    if not NAME_RX.match(name):
        die("the mod name must start with a letter and use only letters, digits and _ (e.g. HomingRockets)")
    meta = all_t[template]
    tok = _tokens(name, author or "Author", game or "C:\\Path\\To\\Game", package)
    tok["{{Template}}"] = template
    tok["{{Loader}}"] = meta.get("loader", "")
    root = Path(to_posix(dest)).expanduser() if dest else Path.cwd()
    out = root / name
    if out.exists() and any(out.iterdir()) and not force:
        die(f"{out} already exists and isn't empty (use --force to write into it)")
    tdir = TEMPLATES / template
    written = []
    for src in sorted(tdir.rglob("*")):
        if src.is_dir() or src.name == "template.json":
            continue
        rel = Path(_fill(src.relative_to(tdir).as_posix(), tok))
        if (out / rel).exists() and not force:
            continue
        _write(src, out / rel, tok)
        written.append(rel.as_posix())
    for spec in meta.get("shared", []):
        sname, _, target = spec.partition(":")
        rel = Path(_fill(target or sname, tok))
        if not (out / rel).exists() or force:
            _write(SHARED / sname, out / rel, tok)
            written.append(rel.as_posix())
    # journal, ignore rules and the marker the commit guard looks for (never overwrite a journal)
    for sname, rel in (("MODLOG.md", "MODLOG.md"), ("gitignore", ".gitignore")):
        if not (out / rel).exists():
            _write(SHARED / sname, out / rel, tok)
            written.append(rel)
    marker = out / ".ump-mod"
    if not marker.exists():
        marker.write_text(json.dumps({"template": template, "name": name, "created": tok["{{Date}}"]}) + "\n",
                          encoding="utf-8")
    return out, written, [_fill(s, tok) for s in meta.get("next", [])]


def main_templates(a):
    for k, v in templates().items():
        print(f"{k:16} {v['description']}  [{v.get('loader', '')}]")


def main_new(a):
    out, written, nxt = new(a.template, a.name, a.dir, a.author or "", a.game or "", a.package, a.force)
    print(f"created {out} ({len(written)} files)")
    for w in written:
        print(f"  {w}")
    if not a.game and a.template not in ("fabric", "tmodloader"):
        print("note: no --game given; set GameDir in the project file to the game's install folder")
    print("next:")
    for i, s in enumerate(nxt, 1):
        print(f"  {i}. {s}")
    print("then: one vertical slice, verified in the real game (skills/mod-any-game step 5)")


def register(sub):
    import argparse
    p = sub.add_parser("mod", help="start a mod from a loader template (BepInEx, MelonLoader, tModLoader, Fabric, ...)",
                       description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cs = p.add_subparsers(dest="cmd", metavar="<cmd>")
    t = cs.add_parser("templates", help="list templates")
    t.set_defaults(func=main_templates)
    n = cs.add_parser("new", help="create a mod folder from a template")
    n.add_argument("template")
    n.add_argument("name", help="PascalCase mod name, e.g. HomingRockets")
    n.add_argument("--dir", help="parent folder (default: current folder)")
    n.add_argument("--game", help="game install folder (goes into the project file as GameDir)")
    n.add_argument("--author", help="your name or handle")
    n.add_argument("--package", help="Java package for fabric (default com.<author>.<mod>)")
    n.add_argument("--force", action="store_true", help="write into an existing folder, overwriting template files")
    n.set_defaults(func=main_new)
