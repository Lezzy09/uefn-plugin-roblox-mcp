"""roblox_studio_* tools: paths, script edits, setup and status."""

from __future__ import annotations

import json

import pytest

from backend import studio_tools as st
from backend.studio_hub import HubError
from backend.test_status import FakeApi


class FakeHub:
    role = "hub"

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict, dict]] = []
        self.source = "const a = 1;\nconst b = 1;\n"
        self.rows = [{"session": "s1", "context": "edit", "place_name": "Place1"}]
        self.error = ""

    def sessions(self) -> list[dict]:
        return self.rows

    def call(self, method: str, params: dict | None = None, **kw: object) -> object:
        if self.error:
            raise HubError(self.error)
        params = params or {}
        self.calls.append((method, params, kw))
        if method == "ping":
            return {"place_id": 0, "place_name": "Place1"}
        if method in ("play_start", "play_stop"):
            count = params.get("players", 1)
            play = [{"session": "server", "context": "server", "place_name": "Place1"}] + [
                {"session": f"client{n}", "context": "client", "place_name": "Game"} for n in range(count, 0, -1)
            ]
            self.rows = self.rows[:1] + (play if method == "play_start" else [])
            return {}
        if method == "run" and params.get("code") == st._PLAYER_NAME:
            return {"returned": [f"Player{str(kw['session'])[len('client'):]}"]}
        if method == "script_read":
            return {"path": params["path"], "class": "Script", "source": self.source, "lines": 2}
        if method == "script_write":
            self.source = params["source"]
            return {"path": params["path"], "lines": 2}
        if method == "tree":
            return {"items": [{"path": ["Workspace", {"name": "Part", "index": 2}], "name": "Part",
                               "class": "Part", "children": 0}], "truncated": False}
        return {}


@pytest.fixture
def kit(monkeypatch, tmp_path):  # type: ignore[no-untyped-def]
    monkeypatch.setattr(st.studio_history, "_root", lambda: tmp_path / "history")
    hub, api = FakeHub(), FakeApi()
    monkeypatch.setattr(st, "hub", lambda: hub)
    st.register_tools(api)

    def run(name: str, *args: object, **kw: object) -> dict:
        return json.loads(api.tools[f"roblox_studio_{name}"](*args, **kw))

    return hub, run


@pytest.mark.parametrize("given, wanted", [
    ("", []), ("game", []), (None, []),
    ("Workspace.Map.Part", ["Workspace", "Map", "Part"]),
    ("game.Workspace.Part[2]", ["Workspace", {"name": "Part", "index": 2}]),
    (["Workspace", "v1.2"], ["Workspace", "v1.2"]),
    ('["Workspace","v1.2"]', ["Workspace", "v1.2"]),
])
def test_parse_path(given, wanted) -> None:
    assert st.parse_path(given) == wanted


@pytest.mark.parametrize("bad", ["Workspace..Part", ["Workspace", 3], [{"index": 1}], {"a": 1}, "Workspace.Part[0]"])
def test_bad_paths_are_refused(bad) -> None:
    with pytest.raises(HubError, match="path"):
        st.parse_path(bad)


def test_paths_come_back_as_text_unless_a_name_needs_the_list() -> None:
    assert st.show_path(["Workspace", {"name": "Part", "index": 2}]) == "Workspace.Part[2]"
    assert st.show_path(["Workspace", "v1.2"]) == ["Workspace", "v1.2"]
    for path in (["Workspace", "A b"], ["Workspace", "x[1]"], ["game"], ["a.b", {"name": "c", "index": 3}]):
        assert st.parse_path(st.show_path(path)) == path


def test_tree_sends_the_parsed_path_and_shows_text_paths(kit) -> None:
    hub, run = kit
    out = run("tree", path="game.Workspace", depth=3)
    assert out["ok"] and out["items"][0]["path"] == "Workspace.Part[2]"
    method, params, kw = hub.calls[0]
    assert method == "tree" and params["path"] == ["Workspace"] and params["depth"] == 3
    assert kw["context"] == "edit"


def test_edit_parses_every_path_in_the_operations(kit) -> None:
    hub, run = kit
    ops = [
        {"op": "create", "parent": "Workspace", "class": "Model", "children": [
            {"class": "ObjectValue", "properties": {"Value": {"t": "Instance", "v": "Workspace.Baseplate"}}}]},
        {"op": "move", "path": "Workspace.A", "parent": "ServerStorage"},
    ]
    assert run("edit", operations=ops, label="Build")["ok"]
    sent = hub.calls[0][1]
    assert sent["label"] == "Build"
    assert sent["operations"][0]["parent"] == ["Workspace"]
    assert sent["operations"][0]["children"][0]["properties"]["Value"]["v"] == ["Workspace", "Baseplate"]
    assert sent["operations"][1] == {"op": "move", "path": ["Workspace", "A"], "parent": ["ServerStorage"]}
    assert ops[1]["path"] == "Workspace.A"  # the caller's list is left alone
    assert run("edit", operations=[])["ok"] is False


def test_script_edit_replaces_one_exact_match_and_guards_against_changes(kit) -> None:
    hub, run = kit
    assert run("script_edit", "ServerScriptService.Main", edits=[{"old": "a = 1", "new": "a = 2"}])["ok"]
    method, params, _ = hub.calls[-1]
    assert method == "script_write" and params["source"] == "const a = 2;\nconst b = 1;\n"
    assert params["expected_source"] == "const a = 1;\nconst b = 1;\n"

    many = run("script_edit", "ServerScriptService.Main", edits=[{"old": "const", "new": "let"}])
    assert many["ok"] is False and "2 times" in many["error"]
    none = run("script_edit", "ServerScriptService.Main", edits=[{"old": "zzz", "new": ""}])
    assert none["ok"] is False and "not found" in none["error"]
    assert run("script_edit", "ServerScriptService.Main")["ok"] is False
    assert run("script_edit", "ServerScriptService.Main", source="")["ok"] and hub.source == ""


def test_script_restore_goes_back_and_can_be_undone(kit) -> None:
    hub, run = kit
    first, where = hub.source, "ServerScriptService.Main"
    assert "0 older" in run("script_edit", where, restore=1)["error"]
    run("script_edit", where, source="two\r\né")
    run("script_edit", where, source="three")
    assert run("script_edit", where, restore=2)["ok"] and hub.source == first
    assert run("script_edit", where, restore=1)["ok"] and hub.source == "three"
    assert run("script_edit", where, restore=3)["ok"] and hub.source == "two\r\né"
    assert run("script_edit", where, source=hub.source)["changed"] is False
    assert run("script_edit", where, source="x", restore=1)["ok"] is False
    assert "0 older" in run("script_edit", "ServerScriptService.Other", restore=1)["error"]


def test_script_history_keeps_the_last_versions(kit) -> None:
    place, path = {"place_id": 7}, ["A"]
    for n in range(st.studio_history.KEEP + 5):
        st.studio_history.save(place, path, str(n))
    assert st.studio_history.count(place, path) == st.studio_history.KEEP
    assert st.studio_history.load(place, path, 1) == str(st.studio_history.KEEP + 4)


def test_script_read_returns_the_asked_lines(kit) -> None:
    _, run = kit
    out = run("script_read", "ServerScriptService.Main", start_line=2, end_line=2)
    assert out["source"] == "const b = 1;" and out["lines"] == 2 and out["start_line"] == 2


def test_run_waits_longer_than_studio_does(kit) -> None:
    hub, run = kit
    assert run("run", "return 1", context="server", timeout=60)["ok"]
    _, params, kw = hub.calls[0]
    assert params == {"code": "return 1", "timeout": 60} and kw["timeout"] > 60 and kw["context"] == "server"


def test_playtest_starts_from_edit_and_stops_from_the_server(kit, monkeypatch) -> None:
    hub, run = kit
    assert run("playtest", "start")["playing"] is True
    assert run("playtest", "stop")["playing"] is False
    assert [(m, kw["context"]) for m, _, kw in hub.calls if m != "run"] == [("play_start", "edit"), ("play_stop", "server")]
    assert run("playtest", "jump")["ok"] is False
    monkeypatch.setattr(st, "PLAY_WAIT_S", 0.2)
    monkeypatch.setattr(hub, "call", lambda *a, **k: {})
    assert "did not start" in run("playtest", "start")["error"]


def test_playtest_with_several_players_names_each_client(kit) -> None:
    hub, run = kit
    out = run("playtest", "start", players=3)
    assert hub.calls[0][1] == {"players": 3}
    assert out["players"] == [
        {"player": "Player1", "session": "client1"},
        {"player": "Player2", "session": "client2"},
        {"player": "Player3", "session": "client3"},
    ]
    run("playtest", "stop")
    run("playtest", "start", players=40)
    starts = [params for method, params, _ in hub.calls if method == "play_start"]
    assert starts[-1] == {"players": 8}


def test_player_names_do_not_wait_for_the_window_to_draw() -> None:
    """A window behind others, or a heavy place still loading, must not leave a player unnamed."""
    assert "ViewportSize" not in st._PLAYER_NAME and "IsLoaded" not in st._PLAYER_NAME


def test_a_player_that_cannot_be_named_says_why(kit, monkeypatch) -> None:
    hub, run = kit
    monkeypatch.setattr(st, "PLAYER_NAME_WAIT_S", 0.3)
    answer = hub.call

    def call(method: str, params: dict | None = None, **kw: object) -> object:
        if method == "run" and kw.get("session") == "client2":
            raise HubError("Studio session client2 is gone.")
        return answer(method, params, **kw)

    monkeypatch.setattr(hub, "call", call)
    out = run("playtest", "start", players=2)
    assert out["players"][0] == {"player": "Player1", "session": "client1"}
    assert out["players"][1]["player"] == "" and "gone" in out["players"][1]["error"]


def test_stop_accepts_the_session_that_started_the_test(kit) -> None:
    hub, run = kit
    run("playtest", "start", players=2, session="s1")
    assert run("playtest", "stop", session="s1")["playing"] is False
    run("playtest", "start", session="s1")
    assert run("playtest", "stop", session="client1")["playing"] is False
    stops = [kw["session"] for method, _, kw in hub.calls if method == "play_stop"]
    assert stops == ["server", "server"]


def test_hub_errors_are_returned_as_text(kit) -> None:
    hub, run = kit
    hub.error = "No Studio window is connected."
    assert run("tree") == {"ok": False, "error": "No Studio window is connected."}


@pytest.mark.parametrize("install, rows, state", [
    ("not_installed", [], "not_installed"),
    ("installed", [], "waiting_for_studio"),
    ("installed", [{"session": "s", "context": "edit"}], "ready"),
    ("outdated", [{"session": "s", "context": "edit"}], "ready"),
])
def test_status_states(kit, monkeypatch, install, rows, state) -> None:
    hub, run = kit
    hub.rows = rows
    monkeypatch.setattr(st.studio_install, "state", lambda: {"state": install, "path": "p", "studio_found": True})
    out = run("status")
    assert out["state"] == state and out["ok"] is (state == "ready") and out["hint"]


def test_setup_installs_only_on_request(kit, monkeypatch) -> None:
    _, run = kit
    done: list[str] = []
    monkeypatch.setattr(st.studio_install, "install", lambda: done.append("i") or {"next": "Restart"})
    monkeypatch.setattr(st.studio_install, "uninstall", lambda: done.append("u") or {"next": "Restart"})
    run("status")
    assert done == []
    assert run("setup")["ok"] and run("setup", action="uninstall")["ok"] and done == ["i", "u"]
    assert run("setup", action="boom")["ok"] is False


def test_serialize_code_embeds_the_path_as_json() -> None:
    code = st.serialize_code("ReplicatedStorage.Anims.Thunder")
    assert '\'["ReplicatedStorage", "Anims", "Thunder"]\'' in code or '"[\\"ReplicatedStorage\\"' in code
    assert "SerializeInstancesAsync" in code
    with pytest.raises(HubError):
        st.serialize_code("")


def test_animation_publish_uploads_what_studio_serialized(monkeypatch, tmp_path) -> None:
    import base64

    hub, api = FakeHub(), FakeApi()
    monkeypatch.setattr(st, "hub", lambda: hub)
    monkeypatch.setattr(st.studio_history, "_root", lambda: tmp_path / "history")
    raw = b"<roblox!\x89\xff binary"
    hub.call = lambda method, params=None, **kw: {"returned": [base64.b64encode(raw).decode()]}  # type: ignore[method-assign]
    seen: dict = {}

    def upload(path, **kw):  # type: ignore[no-untyped-def]
        seen["bytes"] = open(path, "rb").read()
        seen.update(kw)
        return {"operationId": "op1"}

    monkeypatch.setattr(st.cloud, "upload_asset", upload)
    monkeypatch.setattr(st.cloud, "wait_operation", lambda op: {"assetId": "4242"})
    st.register_tools(api)
    out = json.loads(api.tools["roblox_animation_publish"]("ReplicatedStorage.Thunder", "Thunder R15"))
    assert out["ok"] and out["asset_id"] == "4242" and out["content"] == "rbxassetid://4242"
    assert seen["bytes"] == raw and seen["asset_type"] == "Animation"


def test_animation_publish_reports_cloud_errors(monkeypatch, tmp_path) -> None:
    hub, api = FakeHub(), FakeApi()
    monkeypatch.setattr(st, "hub", lambda: hub)
    hub.call = lambda method, params=None, **kw: {"returned": ["PHJvYmxveCE="]}  # type: ignore[method-assign]

    def upload(path, **kw):  # type: ignore[no-untyped-def]
        raise st.cloud.CloudError("Open Cloud API key is required")

    monkeypatch.setattr(st.cloud, "upload_asset", upload)
    st.register_tools(api)
    out = json.loads(api.tools["roblox_animation_publish"]("ReplicatedStorage.Thunder", "Thunder"))
    assert out["ok"] is False and "key" in out["error"]


def test_run_in_game_is_asked_only_when_wanted(kit) -> None:
    hub, run = kit
    run("run", "return 1", context="client", in_game=True)
    run("run", "return 1", context="client")
    assert hub.calls[0][1] == {"code": "return 1", "timeout": 30, "in_game": True}
    assert hub.calls[1][1] == {"code": "return 1", "timeout": 30}
