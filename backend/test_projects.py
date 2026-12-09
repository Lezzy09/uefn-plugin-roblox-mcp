"""Roblox projects tab: which folders count, where we look, and how fast."""

from __future__ import annotations

import json
from pathlib import Path

import backend.projects as projects


def _touch(path: Path, text: str = "") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def _paths(rows: list[dict]) -> set[str]:
    return {r["path"] for r in rows}


def test_rojo_folder_is_a_project(tmp_path: Path) -> None:
    game = tmp_path / "games" / "obby"
    _touch(game / "default.project.json", "{}")

    rows = projects.find_projects([tmp_path])

    assert _paths(rows) == {str(game.resolve())}


def test_folder_with_a_place_file_is_a_project(tmp_path: Path) -> None:
    _touch(tmp_path / "tycoon" / "Tycoon.rbxlx")
    _touch(tmp_path / "racing" / "race.rbxl")
    _touch(tmp_path / "notes" / "readme.txt")

    rows = projects.find_projects([tmp_path])

    assert _paths(rows) == {str((tmp_path / "tycoon").resolve()), str((tmp_path / "racing").resolve())}


def test_generic_folder_is_never_a_project(tmp_path: Path) -> None:
    docs = tmp_path / "Documents"
    _touch(docs / "loose.rbxl")
    _touch(docs / "obby" / "obby.rbxl")

    rows = projects.find_projects([docs], generic={docs.resolve()})

    assert _paths(rows) == {str((docs / "obby").resolve())}


def test_chosen_folder_that_is_a_project_is_listed(tmp_path: Path) -> None:
    _touch(tmp_path / "default.project.json", "{}")

    rows = projects.find_projects([tmp_path])

    assert _paths(rows) == {str(tmp_path.resolve())}


def test_heavy_and_hidden_folders_are_skipped(tmp_path: Path) -> None:
    _touch(tmp_path / "node_modules" / "pkg" / "default.project.json", "{}")
    _touch(tmp_path / ".git" / "x" / "a.rbxl")
    _touch(tmp_path / "Packages" / "lib" / "default.project.json", "{}")

    assert projects.find_projects([tmp_path]) == []


def test_project_subfolders_are_not_separate_projects(tmp_path: Path) -> None:
    game = tmp_path / "game"
    _touch(game / "default.project.json", "{}")
    _touch(game / "build" / "game.rbxl")
    _touch(game / "sub" / "other.project.json", "{}")

    assert _paths(projects.find_projects([tmp_path])) == {str(game.resolve())}


def test_search_stops_at_max_depth(tmp_path: Path) -> None:
    _touch(tmp_path / "a" / "b" / "c" / "d" / "deep.rbxl")

    assert projects.find_projects([tmp_path], max_depth=3) == []
    assert len(projects.find_projects([tmp_path], max_depth=4)) == 1


def test_search_stops_at_folder_budget(tmp_path: Path) -> None:
    for i in range(20):
        _touch(tmp_path / f"f{i:02d}" / "x.rbxl")

    rows = projects.find_projects([tmp_path], max_dirs=5)

    assert 0 < len(rows) < 20


def test_name_comes_from_the_rojo_project(tmp_path: Path) -> None:
    _touch(tmp_path / "repo" / "default.project.json", json.dumps({"name": "Super Obby"}))
    _touch(tmp_path / "plain" / "p.rbxl")

    names = {r["name"] for r in projects.find_projects([tmp_path])}

    assert names == {"Super Obby", "plain"}


def test_same_project_from_two_roots_is_listed_once(tmp_path: Path) -> None:
    _touch(tmp_path / "games" / "obby" / "o.rbxl")

    rows = projects.find_projects([tmp_path, tmp_path / "games"])

    assert len(rows) == 1


def test_missing_root_is_ignored(tmp_path: Path) -> None:
    assert projects.find_projects([tmp_path / "nope"]) == []


def test_folder_setting_accepts_semicolons_and_lines() -> None:
    assert projects.parse_folders(' C:/A ; "D:/B"\nE:/C;; ') == ["C:/A", "D:/B", "E:/C"]
    assert projects.parse_folders(None) == []


def test_studio_registry_gives_last_folder_and_recent_place_folders() -> None:
    values = {
        "rbxl_last_directory": "C:/Users/me/Documents",
        "rbxRecentFile0": "C:/Games/Obby/obby.rbxl",
        "rbxRecentFile1": "D:/Work/Tycoon/tycoon.rbxlx",
        "DraggerMode": 0,
        "Other": "C:/not/a/place.txt",
    }

    dirs = projects.studio_dirs_from_values(values)

    assert [str(d).replace("\\", "/") for d in dirs] == [
        "C:/Users/me/Documents",
        "C:/Games/Obby",
        "D:/Work/Tycoon",
    ]


def test_list_projects_reuses_a_recent_scan(tmp_path: Path, monkeypatch) -> None:
    _touch(tmp_path / "obby" / "o.rbxl")
    calls: list[int] = []
    real = projects.find_projects

    def counting(*args, **kwargs):  # type: ignore[no-untyped-def]
        calls.append(1)
        return real(*args, **kwargs)

    monkeypatch.setattr(projects, "find_projects", counting)
    monkeypatch.setattr(projects, "search_roots", lambda: [tmp_path])
    projects.forget_cache()

    first = projects.list_projects(now=100.0)
    second = projects.list_projects(now=110.0)
    third = projects.list_projects(now=100.0 + projects.CACHE_TTL_S + 1)

    assert first == second == third
    assert len(first) == 1
    assert len(calls) == 2
