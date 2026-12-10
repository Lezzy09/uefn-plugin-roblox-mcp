#!/usr/bin/env python3
"""Pack the compiled Studio plugin (scripts/studio/out) into assets/DuckyStudio.rbxmx.

Run through ``npm run build`` in scripts/studio, which compiles the TypeScript first. Folder rules
are Rojo's: ``init.server.luau`` turns its folder into a Script, ``x.luau`` is a ModuleScript.
"""

from __future__ import annotations

import itertools
import sys
from pathlib import Path
from xml.sax.saxutils import escape

STUDIO = Path(__file__).resolve().parent / "studio"
DEST = STUDIO.parents[1] / "assets" / "DuckyStudio.rbxmx"
PLACEHOLDERS = ("__DUCKY_PORT__", "__DUCKY_TOKEN__")


def _kind(filename: str) -> tuple[str, str] | None:
    """``(instance name, class)`` of a Luau file."""
    for ext in (".luau", ".lua"):
        if filename.endswith(ext):
            stem = filename[: -len(ext)]
            if stem.endswith(".server"):
                return stem[: -len(".server")], "Script"
            return stem, "ModuleScript"
    return None


def _item(cls: str, name: str, source: str | None, children: str, ids: itertools.count) -> str:
    ref = f"RBX{next(ids)}"
    props = f'<string name="Name">{escape(name)}</string>'
    if source is not None:
        if "\x00" in source or any(ord(c) < 32 and c not in "\n\t\r" for c in source):
            raise SystemExit(f"{name}: control characters in the source")
        props += f'<ProtectedString name="Source">{escape(source)}</ProtectedString>'
    return f'<Item class="{cls}" referent="{ref}"><Properties>{props}</Properties>{children}</Item>\n'


def _folder(path: Path, name: str, ids: itertools.count, extra: str = "") -> str:
    cls, source, children = "Folder", None, ""
    for entry in sorted(path.iterdir(), key=lambda p: p.name):
        if entry.is_dir():
            children += _folder(entry, entry.name, ids)
            continue
        kind = _kind(entry.name)
        if kind is None:
            continue
        text = entry.read_text(encoding="utf-8").replace("\r\n", "\n")
        if kind[0] == "init":
            cls, source = kind[1], text
        else:
            children += _item(kind[1], kind[0], text, "", ids)
    return _item(cls, name, source, children + extra, ids)


def build(out: Path, include: Path) -> str:
    ids = itertools.count()
    body = _folder(out, "DuckyStudio", ids, _folder(include, "include", ids))
    if '<Item class="Script"' not in body:
        raise SystemExit("no init.server.luau in the build: run npm run build")
    for mark in PLACEHOLDERS:
        if body.count(mark) != 1:
            raise SystemExit(f"{mark} must appear exactly once, found {body.count(mark)}")
    return f'<roblox version="4">\n{body}</roblox>\n'


if __name__ == "__main__":
    if not (STUDIO / "out").is_dir():
        sys.exit("scripts/studio/out is missing: run npm install && npm run build in scripts/studio")
    DEST.write_text(build(STUDIO / "out", STUDIO / "include"), encoding="utf-8", newline="\n")
    print(f"wrote {DEST} ({DEST.stat().st_size} bytes)")
