"""roblox_ts_publish_textures: which PNGs go, ids written back, no cloud (fakes)."""

from __future__ import annotations

import json
from pathlib import Path

from backend import studio_tools as st
from backend import texture_publish as tp
from backend.test_status import FakeApi

SOURCE = 'export const TEXTURE_IDS = {\n\tfire: "",\n\tsmoke: "rbxassetid://5",\n\tbolt: "",\n};\n'


def make_game(tmp_path: Path) -> Path:
    game = tmp_path / "Game"
    (game / tp.IDS_FILE).parent.mkdir(parents=True)
    (game / tp.IDS_FILE).write_text(SOURCE)
    (game / tp.PNG_FOLDER).mkdir()
    for name in ("fire", "smoke"):
        (game / tp.PNG_FOLDER / f"{name}.png").write_bytes(b"\\x89PNG")
    return game


def test_pending_skips_published_and_missing_png(tmp_path: Path) -> None:
    game = make_game(tmp_path)
    assert [n for n, _ in tp.pending(game, SOURCE, False)] == ["fire"]
    assert [n for n, _ in tp.pending(game, SOURCE, True)] == ["fire", "smoke"]


def test_set_ids() -> None:
    out = tp.set_ids(SOURCE, {"fire": "9"})
    assert '\tfire: "rbxassetid://9",' in out and '\tsmoke: "rbxassetid://5",' in out and '\tbolt: "",' in out


def test_tool_publishes_and_writes(monkeypatch, tmp_path: Path) -> None:
    game = make_game(tmp_path)
    kinds: list[str] = []
    monkeypatch.setattr(st.cloud, "upload_asset", lambda path, **kw: kinds.append(kw["asset_type"]) or {"op": 1})
    monkeypatch.setattr(st.cloud, "wait_operation", lambda op: {"assetId": "42"})
    api = FakeApi()
    st.register_tools(api)
    out = json.loads(api.tools["roblox_ts_publish_textures"](str(game)))
    assert out["ok"] and out["published"] == {"fire": "42"} and kinds == ["Image"]
    assert '\tfire: "rbxassetid://42",' in (game / tp.IDS_FILE).read_text()
