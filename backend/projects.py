"""Roblox projects for the Projects window's "Roblox projects" tab.

A Roblox project is a folder holding a Rojo project file (``*.project.json``), a
Roblox toolchain manifest (wally / rokit / aftman / foreman) or a place file
(``.rbxl`` / ``.rbxlx``). We look only where those usually are: the folders the
person lists in Settings → Roblox, the folder Studio last saved to, the folders of
Studio's recent places, Documents and Desktop. Each search is shallow, skips heavy
and hidden folders, stops inside a project, has a folder budget, and the result is
cached for a minute so opening the window stays instant.
"""

from __future__ import annotations

import json
import os
import re
import sys
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Iterable

from .constants import PLUGIN_ID

CACHE_TTL_S = 60.0
MAX_DEPTH = 3
MAX_DIRS = 4000
FOLDERS_SETTING = "project_folders"

_MARKER_NAMES = frozenset({"wally.toml", "rokit.toml", "aftman.toml", "foreman.toml"})
_PLACE_SUFFIXES = (".rbxl", ".rbxlx")
_SKIP_DIRS = frozenset(
    {
        "node_modules",
        "packages",
        "serverpackages",
        "devpackages",
        "__pycache__",
        "venv",
        "appdata",
        "fortnite projects",
        "unreal projects",
        "site-packages",
    }
)

_lock = threading.Lock()
_cache: tuple[tuple[str, ...], float, list[dict[str, str]]] | None = None


def _is_project(names: Iterable[str]) -> bool:
    for name in names:
        low = name.lower()
        if low.endswith(".project.json") or low.endswith(_PLACE_SUFFIXES) or low in _MARKER_NAMES:
            return True
    return False


def _project_name(path: Path, files: list[str]) -> str:
    """The Rojo project's ``name`` when it has one, else the folder name."""
    rojo = sorted((f for f in files if f.lower().endswith(".project.json")), key=lambda f: f.lower() != "default.project.json")
    for name in rojo[:1]:
        try:
            file = path / name
            if file.stat().st_size <= 256 * 1024:
                data = json.loads(file.read_text(encoding="utf-8-sig"))
                title = str(data.get("name") or "").strip() if isinstance(data, dict) else ""
                if title:
                    return title
        except (OSError, ValueError):
            pass
    return path.name or str(path)


def _skip_dir(name: str) -> bool:
    return name.startswith((".", "$")) or name.lower() in _SKIP_DIRS


def find_projects(
    roots: Iterable[Path | str],
    *,
    generic: Iterable[Path] = (),
    max_depth: int = MAX_DEPTH,
    max_dirs: int = MAX_DIRS,
) -> list[dict[str, str]]:
    """``[{path, name}]`` for every Roblox project in or under *roots*, by name.

    A folder in *generic* (home, Documents, Desktop…) is searched but never listed
    itself: loose place files there are not one project.
    """
    skip_self = {str(Path(g)).lower() for g in generic}
    found: dict[str, dict[str, str]] = {}
    seen: set[str] = set()
    budget = max_dirs
    for root in roots:
        try:
            start = Path(root).resolve()
        except OSError:
            continue
        queue: deque[tuple[Path, int]] = deque([(start, 0)])
        while queue and budget > 0:
            path, depth = queue.popleft()
            key = str(path).lower()
            if key in seen:
                continue
            seen.add(key)
            budget -= 1
            files: list[str] = []
            dirs: list[str] = []
            try:
                with os.scandir(path) as it:
                    for entry in it:
                        try:
                            if entry.is_dir(follow_symlinks=False):
                                dirs.append(entry.name)
                            elif entry.is_file(follow_symlinks=False):
                                files.append(entry.name)
                        except OSError:
                            continue
            except OSError:
                continue
            if _is_project(files) and key not in skip_self and path.parent != path:
                found.setdefault(key, {"path": str(path), "name": _project_name(path, files)})
                continue
            if depth < max_depth:
                queue.extend((path / d, depth + 1) for d in sorted(dirs) if not _skip_dir(d))
    return sorted(found.values(), key=lambda r: (r["name"].casefold(), r["path"].casefold()))


def parse_folders(raw: Any) -> list[str]:
    """Folders from the Settings field: separated by ``;`` or new lines, quotes allowed."""
    out: list[str] = []
    for part in re.split(r"[;\r\n]+", str(raw or "")):
        part = part.strip().strip('"').strip("'").strip()
        if part and part not in out:
            out.append(part)
    return out


def studio_dirs_from_values(values: dict[str, Any]) -> list[Path]:
    """The folder Studio last saved to, then the folders of its recent place files."""
    out: list[Path] = []

    def add(raw: str) -> None:
        path = Path(raw)
        if path not in out:
            out.append(path)

    last = values.get("rbxl_last_directory")
    if isinstance(last, str) and last.strip():
        add(last.strip())
    for value in values.values():
        if isinstance(value, str) and value.strip().lower().endswith(_PLACE_SUFFIXES):
            add(str(Path(value.strip()).parent))
    return out


def _studio_registry_values() -> dict[str, Any]:
    """Values of Studio's settings key and its recent-files keys (Windows only)."""
    if sys.platform != "win32":
        return {}
    try:
        import winreg
    except ImportError:
        return {}
    values: dict[str, Any] = {}

    def read(key: Any, prefix: str) -> None:
        i = 0
        while True:
            try:
                name, data, _kind = winreg.EnumValue(key, i)
            except OSError:
                return
            values[f"{prefix}{name}"] = data
            i += 1

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Roblox\RobloxStudio") as base:
            read(base, "")
            i = 0
            while True:
                try:
                    sub = winreg.EnumKey(base, i)
                except OSError:
                    break
                i += 1
                if "recentfiles" in sub.lower():
                    try:
                        with winreg.OpenKey(base, sub) as key:
                            read(key, f"{sub}/")
                    except OSError:
                        continue
    except OSError:
        return {}
    return values


def _setting_folders() -> list[str]:
    try:
        try:
            from backend.plugin_api import prefs_plugin_get
        except ImportError:  # app older than backend.plugin_api
            from frontend.ui_web.plugin_host_api import prefs_plugin_get

        prefs = prefs_plugin_get(PLUGIN_ID)
    except Exception:  # noqa: BLE001 - settings are optional
        return []
    return parse_folders(prefs.get(FOLDERS_SETTING) if isinstance(prefs, dict) else "")


def _home_folders() -> list[Path]:
    home = Path.home()
    return [home / "Documents", home / "OneDrive" / "Documents", home / "Desktop", home / "OneDrive" / "Desktop"]


def documents_folder() -> Path:
    """Where new projects go: the person's Documents, wherever it is."""
    found = [p for p in _home_folders() if p.name == "Documents"]
    return next((p for p in found if p.is_dir()), found[0])


def generic_folders() -> set[Path]:
    """Folders that hold projects but are never one: home, Documents, Desktop, Downloads."""
    home = Path.home()
    out = {home, home / "Downloads", home / "OneDrive"}
    out.update(_home_folders())
    resolved: set[Path] = set()
    for path in out:
        try:
            resolved.add(path.resolve())
        except OSError:
            continue
    return resolved


def search_roots() -> list[Path]:
    """Where to look, most specific first; folders that do not exist are dropped."""
    roots: list[Path] = [Path(p).expanduser() for p in _setting_folders()]
    roots.extend(studio_dirs_from_values(_studio_registry_values()))
    roots.extend(_home_folders())
    out: list[Path] = []
    for path in roots:
        try:
            if path.is_dir() and path not in out:
                out.append(path)
        except OSError:
            continue
    return out


def forget_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def list_projects(*, now: float | None = None) -> list[dict[str, str]]:
    """The tab's rows, from a scan at most :data:`CACHE_TTL_S` old."""
    global _cache
    clock = time.monotonic() if now is None else now
    roots = search_roots()
    key = tuple(str(r) for r in roots)
    with _lock:
        if _cache and _cache[0] == key and clock - _cache[1] < CACHE_TTL_S:
            return list(_cache[2])
    rows = find_projects(roots, generic=generic_folders())
    with _lock:
        _cache = (key, clock, rows)
    return list(rows)
