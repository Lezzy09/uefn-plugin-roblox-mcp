"""TypeScript games: create one from the template, compile it, read it as a Rojo tree."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

PROJECT_FILE = "default.project.json"
COMPILER = Path("node_modules", "roblox-ts", "out", "CLI", "cli.js")
INSTALL_TIMEOUT_S = 600
COMPILE_TIMEOUT_S = 300
MAX_ERRORS = 50

_ANSI = re.compile(r"\x1b\[[0-9;]*m")
_ERROR = re.compile(r"^(?:(?P<file>.+?):(?P<line>\d+):(?P<column>\d+) - )?error TS ?(?P<code>\d+|roblox-ts): (?P<text>.*)$")
_NAME = re.compile(r"[\w][\w .-]{0,58}[\w]|[\w]")
_RESERVED = re.compile(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?")


class GameError(RuntimeError):
    """A failure the agent or the person can act on."""


# -- create ---------------------------------------------------------------------------------


def template_dir() -> Path:
    here = Path(__file__).resolve().parent
    for root in (here.parent, here, here.parent.parent):
        if (root / "assets" / "ts-template" / PROJECT_FILE).is_file():
            return root / "assets" / "ts-template"
    raise GameError("The game template is missing. Reinstall ROBLOX MCP from the Store.")


def default_folder() -> Path:
    from .projects import documents_folder

    return documents_folder() / "Roblox"


def create(name: str, folder: str = "") -> dict[str, Any]:
    name = (name or "").strip()
    if not _NAME.fullmatch(name) or _RESERVED.fullmatch(name):
        raise GameError("The name must be usable as a folder name: letters, digits, spaces, - and _, 60 at most.")
    root = (Path(folder).expanduser() if folder else default_folder()) / name
    if not root.is_absolute():
        raise GameError("folder must be a full path")
    if root.exists():
        raise GameError(f"{root} already exists. Pick another name, or build that project.")
    root.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(template_dir(), root, ignore=shutil.ignore_patterns("node_modules", "out", "include"))
    (root / "gitignore").rename(root / ".gitignore")
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "game"
    _rename(root / "package.json", slug)
    _rename(root / "package-lock.json", slug)
    _rename(root / PROJECT_FILE, name)
    install_packages(root)
    return {"path": str(root), "name": name, "next": "Edit src/, then roblox_ts_build with this path."}


def _rename(path: Path, name: str) -> None:
    if not path.is_file():
        return
    data = json.loads(path.read_text(encoding="utf-8"))
    data["name"] = name
    if "" in (data.get("packages") or {}):
        data["packages"][""]["name"] = name
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8", newline="\n")


# -- node -----------------------------------------------------------------------------------


def _tool(name: str) -> str:
    found = shutil.which(name)
    if not found:
        raise GameError("Node.js is needed for TypeScript games. Install the LTS version from https://nodejs.org, "
                        "then restart Ducky.")
    return found


def _run(command: list[str], cwd: Path, timeout: int) -> tuple[int, str]:
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    try:
        done = subprocess.run(command, cwd=str(cwd), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, timeout=timeout, creationflags=flags, check=False)
    except subprocess.TimeoutExpired as exc:
        raise GameError(f"{Path(command[0]).stem} did not finish within {timeout} s.") from exc
    return done.returncode, _ANSI.sub("", done.stdout.decode("utf-8", "replace"))


def install_packages(root: Path) -> None:
    _tool("node")
    verb = "ci" if (root / "package-lock.json").is_file() else "install"
    # Packages are Luau and types: none of them needs to run an install script.
    code, out = _run([_tool("npm"), verb, "--ignore-scripts", "--no-audit", "--no-fund"], root, INSTALL_TIMEOUT_S)
    if code:
        raise GameError(f"npm {verb} failed in {root}:\n{out.strip()[-1500:]}")


def compile_game(root: Path) -> list[dict[str, Any]]:
    """Compile; the errors, or [] when it worked."""
    node = _tool("node")
    if not (root / "package.json").is_file():
        raise GameError(f"{root} has no package.json: it is not a TypeScript game.")
    if not (root / COMPILER).is_file():
        install_packages(root)
        if not (root / COMPILER).is_file():
            raise GameError("roblox-ts is not in this project's package.json.")
    code, out = _run([node, str(root / COMPILER)], root, COMPILE_TIMEOUT_S)
    errors = parse_errors(out)
    if code and not errors:
        raise GameError(f"The compiler stopped:\n{out.strip()[-1500:]}")
    return errors


def parse_errors(output: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    more = False
    for line in _ANSI.sub("", output).splitlines():
        found = _ERROR.match(line)
        if found:
            code = found["code"]
            rows.append({"file": (found["file"] or "").replace("\\", "/"), "line": int(found["line"] or 0),
                         "column": int(found["column"] or 0), "code": code if code == "roblox-ts" else f"TS{code}",
                         "message": found["text"].strip()})
            more = True
        elif more and line.startswith("  ") and line.strip():
            rows[-1]["message"] += " " + line.strip()
        else:
            more = False
    return rows


# -- rojo tree ------------------------------------------------------------------------------


def project_tree(root: Path) -> tuple[str, list[dict[str, Any]]]:
    """``(project name, roots)``: every ``$path`` node of the project, as the plugin's sync wants it."""
    data = _load_project(root / PROJECT_FILE)
    roots: list[dict[str, Any]] = []
    top = root.resolve()

    def walk(node: dict[str, Any], path: list[str]) -> None:
        if "$path" in node:
            if not path:
                raise GameError(f"{PROJECT_FILE}: the tree itself cannot have a $path here.")
            roots.append({"path": path, "node": _node(node, root, top) or {"c": "Folder"}})
            return
        for name, child in _children(node):
            walk(child, [*path, name])

    walk(data["tree"], [])
    if not roots:
        raise GameError(f"{PROJECT_FILE} has no $path: there is nothing to send.")
    return str(data.get("name") or root.name), roots


def _load_project(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError as exc:
        raise GameError(f"No {path.name} in {path.parent}.") from exc
    except ValueError as exc:
        raise GameError(f"{path} is not valid JSON: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("tree"), dict):
        raise GameError(f"{path} has no tree.")
    return data


def _children(node: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    return [(k, v) for k, v in node.items() if not k.startswith("$") and isinstance(v, dict)]


def _node(node: dict[str, Any], base: Path, top: Path) -> dict[str, Any] | None:
    """A project node and what is below it. None when it holds no code."""
    out: dict[str, Any] | None = None
    target = node.get("$path")
    if isinstance(target, dict):
        target = target.get("optional")
        if target and not (base / target).exists():
            target = None
    if target:
        full = (base / str(target)).resolve()
        if not full.is_relative_to(top):
            raise GameError(f"$path {target} is outside the project folder.")
        if not full.exists():
            raise GameError(f"$path {target} is missing in {base}.")
        found = _snapshot(full, top)
        out = found[1] if found else None
    kids = {name: kid for name, child in _children(node) if (kid := _node(child, base, top))}
    if kids:
        out = out or {"c": str(node.get("$className") or "Folder")}
        out["k"] = {**out.get("k", {}), **kids}
    return out


def _snapshot(path: Path, top: Path) -> tuple[str, dict[str, Any]] | None:
    if path.is_file():
        kind = _script(path.name)
        if not kind:
            return None
        return kind[0], {"c": kind[1], "s": _source(path)}
    project = path / PROJECT_FILE
    if project.is_file():
        data = _load_project(project)
        node = _node(data["tree"], path, top)
        return (str(data.get("name") or path.name), node) if node else None
    out: dict[str, Any] = {"c": "Folder"}
    kids: dict[str, Any] = {}
    for entry in sorted(path.iterdir(), key=lambda p: p.name):
        if entry.name.startswith("."):
            continue
        found = _snapshot(entry, top)
        if not found:
            continue
        if entry.is_file() and found[0] == "init":
            out = found[1]
        else:
            kids[found[0]] = found[1]
    if kids:
        out["k"] = kids
    return (path.name, out) if kids or "s" in out else None


def _script(filename: str) -> tuple[str, str] | None:
    for ext in (".luau", ".lua"):
        if filename.endswith(ext):
            stem = filename[: -len(ext)]
            for suffix, cls in ((".server", "Script"), (".client", "LocalScript")):
                if stem.endswith(suffix):
                    return stem[: -len(suffix)], cls
            return stem, "ModuleScript"
    return None


def _source(path: Path) -> str:
    try:
        return path.read_bytes().decode("utf-8-sig").replace("\r\n", "\n")
    except UnicodeDecodeError as exc:
        raise GameError(f"{path} is not UTF-8 text.") from exc


# -- build ----------------------------------------------------------------------------------


def build(project: str, send: Callable[[dict[str, Any]], Any] | None) -> dict[str, Any]:
    """Compile, then hand the tree to ``send`` (Studio)."""
    root = Path(project or "").expanduser()
    if not project or not root.is_absolute() or not root.is_dir():
        raise GameError("project is the full path of the game's folder.")
    errors = compile_game(root)
    if errors:
        return {"compiled": False, "error_count": len(errors), "errors": errors[:MAX_ERRORS], "studio": None,
                "next": "Nothing was sent to Studio. Fix the errors and build again."}
    name, roots = project_tree(root)
    return {"compiled": True, "studio": send({"project": name, "roots": roots}) if send else None}
