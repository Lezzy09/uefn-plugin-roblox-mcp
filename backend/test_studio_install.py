"""Installing the Studio plugin: token, placeholders, updates, removal."""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from backend import studio_install as si


@pytest.fixture
def pc(tmp_path, monkeypatch):  # type: ignore[no-untyped-def]
    monkeypatch.setattr(si, "plugins_dir", lambda: tmp_path / "Roblox" / "Plugins")
    monkeypatch.setattr(si, "_token_file", lambda: tmp_path / "ducky" / "studio_link.token")
    monkeypatch.setattr(si, "studio_present", lambda: True)
    return tmp_path


def test_token_is_random_long_and_stable(pc) -> None:
    token = si.link_token()
    assert re.fullmatch(r"[A-Za-z0-9_-]{43}", token)
    assert si.link_token() == token
    (pc / "ducky" / "studio_link.token").unlink()
    assert si.link_token() != token


def test_shipped_plugin_has_placeholders_and_no_secret() -> None:
    text = si.template_path().read_text(encoding="utf-8")
    ET.fromstring(text)
    assert text.count("__DUCKY_PORT__") == 1 and text.count("__DUCKY_TOKEN__") == 1


def test_install_fills_in_this_pc_and_uninstall_removes_only_our_file(pc) -> None:
    assert si.state()["state"] == "not_installed"
    other = si.plugins_dir() / "Other.rbxm"
    other.parent.mkdir(parents=True)
    other.write_text("keep")

    done = si.install()
    assert done["changed"] is True and "restart" in done["next"].lower()
    text = si.plugin_path().read_text(encoding="utf-8")
    assert si.link_token() in text and str(si.PORT) in text
    assert "__DUCKY_PORT__" not in text and "__DUCKY_TOKEN__" not in text
    assert si.link_token() not in str(done) and si.link_token() not in str(si.state())
    assert si.state()["state"] == "installed"
    assert si.install()["changed"] is False

    assert si.uninstall()["changed"] is True
    assert si.state()["state"] == "not_installed" and other.read_text() == "keep"
    assert si.uninstall()["changed"] is False


def test_old_plugin_is_updated_only_when_already_installed(pc) -> None:
    assert si.update_if_installed() is False
    assert not si.plugin_path().exists()
    si.install()
    si.plugin_path().write_text("old build", encoding="utf-8")
    assert si.state()["state"] == "outdated"
    assert si.update_if_installed() is True
    assert si.state()["state"] == "installed"


def test_install_without_studio_says_so(pc, monkeypatch) -> None:
    monkeypatch.setattr(si, "studio_present", lambda: False)
    with pytest.raises(si.InstallError, match="Roblox Studio"):
        si.install()


def test_packer_follows_rojo_names(tmp_path: Path) -> None:
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "build_studio_plugin", Path(__file__).resolve().parents[1] / "scripts" / "build_studio_plugin.py"
    )
    packer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(packer)
    out, include = tmp_path / "out", tmp_path / "include"
    (out / "methods").mkdir(parents=True)
    include.mkdir()
    (out / "init.server.luau").write_text("print('<&>')")
    (out / "config.luau").write_text("return {'__DUCKY_PORT__', '__DUCKY_TOKEN__'}")
    (out / "methods" / "init.luau").write_text("return 1")
    (out / "methods" / "tree.luau").write_text("return 2")
    (include / "RuntimeLib.lua").write_text("return 3")
    root = ET.fromstring(packer.build(out, include)).find("Item")

    def shape(item):  # type: ignore[no-untyped-def]
        return (item.get("class"), item.find("Properties/string").text, [shape(c) for c in item.findall("Item")])

    assert shape(root) == ("Script", "DuckyStudio", [
        ("ModuleScript", "config", []),
        ("ModuleScript", "methods", [("ModuleScript", "tree", [])]),
        ("Folder", "include", [("ModuleScript", "RuntimeLib", [])]),
    ])
    assert root.find("Properties/ProtectedString").text == "print('<&>')"
