"""TypeScript games: Rojo tree, compiler errors, project creation."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend import ts_games as tg


def _write(root: Path, files: dict[str, str]) -> None:
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="")


def _project(tree: dict, name: str = "game") -> str:
    return json.dumps({"name": name, "tree": tree})


def test_tree_follows_rojo_rules(tmp_path: Path) -> None:
    _write(tmp_path, {
        "default.project.json": _project({
            "$className": "DataModel",
            "ReplicatedStorage": {
                "inc": {"$path": "include", "node_modules": {"$className": "Folder", "@rbxts": {"$path": "nm/@rbxts"}}},
                "TS": {"$path": "out/shared"},
            },
            "StarterPlayer": {"StarterPlayerScripts": {"TS": {"$path": "out/client"}}},
        }),
        "include/RuntimeLib.lua": "runtime",
        "nm/@rbxts/react/default.project.json": _project({"$path": "src"}, "React"),
        "nm/@rbxts/react/src/init.lua": "react",
        "nm/@rbxts/react/src/None.roblox.lua": "none",
        "nm/@rbxts/react/src/index.d.ts": "types",
        "nm/@rbxts/types/index.d.ts": "types only",
        "nm/@rbxts/services/init.luau": "services",
        "nm/@rbxts/services/package.json": "{}",
        "out/shared/config.luau": "config\r\nline",
        "out/shared/deep/init.luau": "deep",
        "out/shared/deep/x.luau": "x",
        "out/client/main.client.luau": "main",
        "out/client/run.server.luau": "srv",
    })
    name, roots = tg.project_tree(tmp_path)
    assert name == "game"
    got = {tuple(r["path"]): r["node"] for r in roots}
    assert got == {
        ("ReplicatedStorage", "inc"): {"c": "Folder", "k": {
            "RuntimeLib": {"c": "ModuleScript", "s": "runtime"},
            "node_modules": {"c": "Folder", "k": {"@rbxts": {"c": "Folder", "k": {
                "React": {"c": "ModuleScript", "s": "react", "k": {"None.roblox": {"c": "ModuleScript", "s": "none"}}},
                "services": {"c": "ModuleScript", "s": "services"},
            }}}},
        }},
        ("ReplicatedStorage", "TS"): {"c": "Folder", "k": {
            "config": {"c": "ModuleScript", "s": "config\nline"},
            "deep": {"c": "ModuleScript", "s": "deep", "k": {"x": {"c": "ModuleScript", "s": "x"}}},
        }},
        ("StarterPlayer", "StarterPlayerScripts", "TS"): {"c": "Folder", "k": {
            "main": {"c": "LocalScript", "s": "main"}, "run": {"c": "Script", "s": "srv"},
        }},
    }


@pytest.mark.parametrize("target, text", [("../outside", "outside"), ("missing", "missing")])
def test_tree_refuses_paths_outside_the_project_or_missing(tmp_path: Path, target: str, text: str) -> None:
    game = tmp_path / "game"
    _write(tmp_path, {"outside/a.luau": "secret",
                      "game/default.project.json": _project({"ReplicatedStorage": {"A": {"$path": target}}})})
    with pytest.raises(tg.GameError, match=text):
        tg.project_tree(game)


def test_tree_needs_a_project_file(tmp_path: Path) -> None:
    with pytest.raises(tg.GameError, match="default.project.json"):
        tg.project_tree(tmp_path)


def test_compiler_errors_are_read_with_their_place() -> None:
    out = (
        "\x1b[96msrc/shared/net.ts\x1b[0m:\x1b[93m72\x1b[0m:\x1b[93m29\x1b[0m - \x1b[91merror\x1b[0m\x1b[90m TS2370: \x1b[0m"
        "A rest parameter must be of an array type.\n\n\x1b[7m72\x1b[0m   handler\n\n"
        "\x1b[96msrc/a.server.ts\x1b[0m:\x1b[93m1\x1b[0m:\x1b[93m8\x1b[0m - \x1b[91merror\x1b[0m\x1b[90m TS roblox-ts: \x1b[0mNo `any`!\n"
        "  More about it.\n\n\x1b[7m1\x1b[0m x\n"
        "\x1b[91merror\x1b[0m\x1b[90m TS roblox-ts: \x1b[0mIncorrect file name: `init.ts`!\n"
    )
    assert tg.parse_errors(out) == [
        {"file": "src/shared/net.ts", "line": 72, "column": 29, "code": "TS2370", "message": "A rest parameter must be of an array type."},
        {"file": "src/a.server.ts", "line": 1, "column": 8, "code": "roblox-ts", "message": "No `any`! More about it."},
        {"file": "", "line": 0, "column": 0, "code": "roblox-ts", "message": "Incorrect file name: `init.ts`!"},
    ]


def test_create_copies_the_template_under_the_new_name(tmp_path: Path, monkeypatch) -> None:
    installed: list[Path] = []
    monkeypatch.setattr(tg, "install_packages", installed.append)
    out = tg.create("My Obby 2", str(tmp_path))
    root = tmp_path / "My Obby 2"
    assert out["path"] == str(root) and installed == [root]
    assert json.loads((root / "package.json").read_text())["name"] == "my-obby-2"
    assert json.loads((root / "default.project.json").read_text())["name"] == "My Obby 2"
    assert "node_modules" in (root / ".gitignore").read_text() and not (root / "gitignore").exists()
    assert (root / "src/shared/net.ts").is_file() and not (root / "node_modules").exists()
    with pytest.raises(tg.GameError, match="already"):
        tg.create("My Obby 2", str(tmp_path))


@pytest.mark.parametrize("name", ["", "..", "a/b", "a\\b", "x" * 61, "CON", "ends.", "q?"])
def test_create_refuses_names_that_are_not_a_folder_name(tmp_path: Path, name: str) -> None:
    with pytest.raises(tg.GameError, match="name"):
        tg.create(name, str(tmp_path))


def test_missing_node_says_what_to_install(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(tg.shutil, "which", lambda _: None)
    _write(tmp_path, {"default.project.json": "{}", "package.json": "{}"})
    with pytest.raises(tg.GameError, match="nodejs.org"):
        tg.compile_game(tmp_path)


def test_build_sends_only_what_compiles(tmp_path: Path, monkeypatch) -> None:
    sent: list[dict] = []
    _write(tmp_path, {"default.project.json": _project({"ReplicatedStorage": {"TS": {"$path": "out"}}}), "out/a.luau": "1"})
    send = lambda params: sent.append(params) or {"created": 1}  # noqa: E731
    monkeypatch.setattr(tg, "compile_game", lambda _: [{"file": "a.ts", "line": 1, "column": 1, "code": "TS1", "message": "x"}])
    out = tg.build(str(tmp_path), send)
    assert out["compiled"] is False and out["errors"] and not sent
    monkeypatch.setattr(tg, "compile_game", lambda _: [])
    out = tg.build(str(tmp_path), send)
    assert out["compiled"] is True and out["studio"] == {"created": 1} and sent[0]["project"] == "game"
    assert tg.build(str(tmp_path), None)["studio"] is None
