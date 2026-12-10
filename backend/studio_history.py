"""Older versions of the scripts Ducky changed: Studio's own undo does not cover script code."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from typing import Any

from . import runtime

KEEP = 50


def _root() -> Path:
    return runtime.appdata_root() / "script_history"


def _folder(place: dict[str, Any], path: list[Any]) -> Path:
    # A local or unpublished place has id 0: its name is all there is.
    key = json.dumps([place.get("place_id") or place.get("place_name") or "", path])
    return _root() / hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]


def _versions(folder: Path) -> list[Path]:
    """Newest first."""
    return sorted(folder.glob("*.txt"), key=lambda p: p.name, reverse=True) if folder.is_dir() else []


def save(place: dict[str, Any], path: list[Any], source: str) -> None:
    folder = _folder(place, path)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{time.time_ns():020d}.txt").write_bytes(source.encode("utf-8"))
    for old in _versions(folder)[KEEP:]:
        old.unlink(missing_ok=True)


def load(place: dict[str, Any], path: list[Any], back: int) -> str | None:
    """The text before the last change (1), the one before that (2)..., or None."""
    rows = _versions(_folder(place, path))
    return rows[back - 1].read_bytes().decode("utf-8") if 1 <= back <= len(rows) else None


def count(place: dict[str, Any], path: list[Any]) -> int:
    return len(_versions(_folder(place, path)))
