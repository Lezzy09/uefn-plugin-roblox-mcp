"""Publish a TypeScript game's effect textures as Roblox images (roblox_ts_publish_textures).

The game keeps a copy of each texture in its code (src/client/vfx/tex, drawn through EditableImage, which a
published game may only use with "Allow Mesh / Image APIs" on). Its textures/ folder holds the same pictures as
PNG: published as images, they work in every game. Their ids go into src/client/vfx/textureIds.ts.
"""

from __future__ import annotations

import re
from pathlib import Path

IDS_FILE = Path("src") / "client" / "vfx" / "textureIds.ts"
PNG_FOLDER = Path("textures")

_ENTRY = re.compile(r'^(\s*)(\w+): "([^"]*)",\s*$', re.M)


class TexturesFileError(ValueError):
    pass


def texture_names(source: str) -> list[str]:
    names = [m.group(2) for m in _ENTRY.finditer(source)]
    if not names:
        raise TexturesFileError('src/client/vfx/textureIds.ts lists no textures; each line looks like: fire: "",')
    return names


def set_ids(source: str, ids: dict[str, str]) -> str:
    def replace(match: re.Match[str]) -> str:
        indent, name, old = match.groups()
        new = f"rbxassetid://{ids[name]}" if ids.get(name) else old
        return f'{indent}{name}: "{new}",'

    return _ENTRY.sub(replace, source)


def pending(root: Path, source: str, again: bool) -> list[tuple[str, Path]]:
    """Textures to publish: listed in textureIds.ts, with a PNG, and not published yet (unless again)."""
    current = {m.group(2): m.group(3) for m in _ENTRY.finditer(source)}
    todo: list[tuple[str, Path]] = []
    for name in texture_names(source):
        png = root / PNG_FOLDER / f"{name}.png"
        if png.is_file() and (again or not current.get(name)):
            todo.append((name, png))
    return todo
