"""Put the Ducky Studio plugin, with this PC's port and token, into Studio's Plugins folder."""

from __future__ import annotations

import os
import secrets
import sys
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from . import runtime

PORT = 47810
FILE_NAME = "DuckyStudio.rbxmx"
RESTART = "Save your work, then restart Roblox Studio: it loads plugins only when it starts."


class InstallError(RuntimeError):
    """A failure the person can act on."""


def template_path() -> Path:
    here = Path(__file__).resolve().parent
    # The compiled Store build is one module at the plugin root; the source tree has backend/.
    for root in (here.parent, here, here.parent.parent):
        path = root / "assets" / FILE_NAME
        if path.is_file():
            return path
    raise InstallError("The Ducky Studio plugin file is missing. Reinstall ROBLOX MCP from the Store.")


def plugins_dir() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Documents" / "Roblox" / "Plugins"
    return runtime._localappdata() / "Roblox" / "Plugins"


def plugin_path() -> Path:
    return plugins_dir() / FILE_NAME


def studio_present() -> bool:
    if sys.platform == "darwin":
        return Path("/Applications/RobloxStudio.app").is_dir()
    if sys.platform != "win32":
        return False
    return any((runtime._localappdata() / "Roblox" / "Versions").glob("*/RobloxStudioBeta.exe"))


def _token_file() -> Path:
    return runtime.appdata_root() / "studio_link.token"


def link_token() -> str:
    """This PC's token, made on first use. Several processes may ask at once."""
    path = _token_file()
    for _ in range(2):
        try:
            token = path.read_text(encoding="ascii").strip()
            if len(token) >= 43:
                return token
            path.unlink()
        except FileNotFoundError:
            pass
        path.parent.mkdir(parents=True, exist_ok=True)
        draft = path.with_name(f"{path.name}.{os.getpid()}.{secrets.token_hex(4)}")
        fd = os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="ascii") as fh:
            fh.write(secrets.token_urlsafe(32))
        try:
            os.link(draft, path)  # fails when another process was first: use its token
        except FileExistsError:
            pass
        except OSError:  # a disk without hard links
            os.replace(draft, path)
            continue
        draft.unlink()
    return path.read_text(encoding="ascii").strip()


def _wanted() -> str:
    text = template_path().read_text(encoding="utf-8")
    return text.replace("__DUCKY_PORT__", str(PORT)).replace("__DUCKY_TOKEN__", escape(link_token()))


def state() -> dict[str, Any]:
    path = plugin_path()
    if not path.is_file():
        name = "not_installed"
    elif path.read_text(encoding="utf-8", errors="replace") == _wanted():
        name = "installed"
    else:
        name = "outdated"
    return {"state": name, "path": str(path), "studio_found": studio_present()}


def _write() -> None:
    path = plugin_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    # Not a .rbxmx name: Studio would load a half-written draft as a second plugin.
    draft = path.with_name(f"{FILE_NAME}.{os.getpid()}.tmp")
    draft.write_text(_wanted(), encoding="utf-8", newline="\n")
    os.replace(draft, path)


def install() -> dict[str, Any]:
    if not studio_present():
        raise InstallError("Roblox Studio was not found on this PC. Install it and open it once, then retry.")
    if state()["state"] == "installed":
        return {"changed": False, **state(), "next": "Already installed. Open a place in Studio. " + RESTART}
    _write()
    return {"changed": True, **state(), "next": RESTART}


def update_if_installed() -> bool:
    """After a ROBLOX MCP update. Never installs where the person did not ask for it."""
    if state()["state"] != "outdated":
        return False
    _write()
    return True


def uninstall() -> dict[str, Any]:
    path = plugin_path()
    changed = path.is_file()
    if changed:
        path.unlink()
    return {"changed": changed, **state(), "next": RESTART if changed else "It was not installed."}
