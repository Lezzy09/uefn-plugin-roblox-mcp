"""roblox_ts_publish_animations: names, ids written back, owner detection, Studio exchange (fake hub, no cloud)."""

from __future__ import annotations

import base64
import json
from pathlib import Path

import pytest

from backend import anim_publish as ap
from backend import studio_tools as st
from backend.test_status import FakeApi

SOURCE = '''export const ANIMATIONS = {
\tthunder: { r6: "", r15: "" },
\tfireDragon: { r6: "rbxassetid://1", r15: "" },
};
'''


def test_names_and_clip_constants() -> None:
    assert ap.animation_names(SOURCE) == ["thunder", "fireDragon"]
    assert ap.clip_constant("thunder") == "THUNDER_CLIP"
    assert ap.clip_constant("fireDragon") == "FIRE_DRAGON_CLIP"
    assert ap.clip_constant("jab1") == "JAB1_CLIP"
    with pytest.raises(ap.AnimationsFileError):
        ap.animation_names("export const ANIMATIONS = {};")


def test_set_ids_keeps_rigs_not_given() -> None:
    out = ap.set_ids(SOURCE, {"thunder": {"R6": "11", "R15": "12"}, "fireDragon": {"R15": "22"}})
    assert 'thunder: { r6: "rbxassetid://11", r15: "rbxassetid://12" },' in out
    assert 'fireDragon: { r6: "rbxassetid://1", r15: "rbxassetid://22" },' in out


def test_owner_group_only_for_group_games() -> None:
    assert st.owner_group("Group", "777") == "777"
    assert st.owner_group("User", "5") == ""
    assert st.owner_group("Group", "0") == ""


def test_export_code_names_every_clip() -> None:
    code = ap.export_code(["thunder", "fireDragon"])
    assert "THUNDER_CLIP" in code and "FIRE_DRAGON_CLIP" in code and ap.EXPORT_FOLDER in code


class StudioDouble:
    def __init__(self, creator_type: str = "Group", creator_id: str = "777") -> None:
        self.runs: list[str] = []
        self.creator = (creator_type, creator_id)

    def sessions(self) -> list[dict]:
        return [{"session": "s1", "context": "edit", "place_name": "Game"}]

    def call(self, method: str, params: dict | None = None, **kw: object) -> object:
        code = (params or {}).get("code", "")
        self.runs.append(code)
        if "toKeyframeSequence" in code:
            made = [{"name": "thunder", "rig": "R6"}, {"name": "thunder", "rig": "R15"}]
            return {"returned": [json.dumps({"creatorType": self.creator[0], "creatorId": self.creator[1], "made": made})]}
        if "SerializeInstancesAsync" in code:
            return {"returned": [base64.b64encode(b"<roblox!").decode(), *self.creator]}
        return {"returned": [True]}


def test_publish_all_writes_ids_and_uses_the_owning_group(monkeypatch, tmp_path: Path) -> None:
    game = tmp_path / "Game"
    (game / "src" / "shared").mkdir(parents=True)
    (game / ap.ANIMATIONS_FILE).write_text('export const ANIMATIONS = {\n\tthunder: { r6: "", r15: "" },\n};\n')
    studio, api = StudioDouble(), FakeApi()
    monkeypatch.setattr(st, "hub", lambda: studio)
    owners: list[str] = []
    counter = iter(range(100, 200))

    def upload(path, **kw):  # type: ignore[no-untyped-def]
        owners.append(kw.get("group_id", ""))
        return {"operationId": "op"}

    monkeypatch.setattr(st.cloud, "upload_asset", upload)
    monkeypatch.setattr(st.cloud, "wait_operation", lambda op: {"assetId": str(next(counter))})
    st.register_tools(api)
    out = json.loads(api.tools["roblox_ts_publish_animations"](str(game)))
    assert out["ok"] and len(out["published"]) == 2 and out["owner"] == "group 777"
    assert owners == ["777", "777"]
    text = (game / ap.ANIMATIONS_FILE).read_text()
    assert 'thunder: { r6: "rbxassetid://100", r15: "rbxassetid://101" },' in text
    assert ap.EXPORT_FOLDER in studio.runs[-1] and "Destroy" in studio.runs[-1]


def test_publish_all_needs_a_template_game(monkeypatch, tmp_path: Path) -> None:
    api = FakeApi()
    monkeypatch.setattr(st, "hub", lambda: StudioDouble())
    st.register_tools(api)
    out = json.loads(api.tools["roblox_ts_publish_animations"](str(tmp_path)))
    assert out["ok"] is False and "roblox_ts_create" in out["error"]


def test_template_animations_all_have_a_clip() -> None:
    """Every animation the template lists has its <NAME>_CLIP exported by poses.ts (directly or re-exported)."""
    src = Path(__file__).resolve().parents[1] / "assets" / "ts-template" / "src"
    names = ap.animation_names((src / "shared" / "animations.ts").read_text(encoding="utf-8"))
    abilities = src / "client" / "abilities"
    exported = (abilities / "poses.ts").read_text(encoding="utf-8") + (abilities / "comboPoses.ts").read_text(encoding="utf-8")
    assert "jab4" in names
    for name in names:
        assert f"export const {ap.clip_constant(name)}" in exported, name
