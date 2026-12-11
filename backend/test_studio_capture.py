"""roblox_studio_capture: sheet layout, window choice, and the tool's flow with Studio and the screen faked."""

from __future__ import annotations

import json

import pytest
from PIL import Image

from backend import studio_capture as sc
from backend import studio_tools as st
from backend.test_status import FakeApi


def test_contact_sheet_keeps_order_and_ratio() -> None:
    frames = [(i * 0.5, Image.new("RGB", (400, 200), (i * 30, 0, 0))) for i in range(6)]
    sheet = sc.contact_sheet(frames, columns=4, width=800)
    assert sheet.size == (800, 200)  # 2 rows of 200x100 cells
    assert sheet.getpixel((250, 60))[0] == 30  # second frame, top row
    assert sheet.getpixel((50, 160))[0] == 120  # fifth frame starts the second row


def test_pick_window_prefers_view_size_then_name(monkeypatch) -> None:
    wins = [{"hwnd": 1, "pid": 1, "title": "Place1 - Roblox Studio"}, {"hwnd": 2, "pid": 2, "title": "Arena - Roblox Studio"}]
    monkeypatch.setattr(sc, "studio_windows", lambda: wins)
    monkeypatch.setattr(sc, "_WIN", True)
    monkeypatch.setattr(sc, "_DpiAware", lambda: __import__("contextlib").nullcontext())
    monkeypatch.setattr(sc, "_viewport_child", lambda hwnd, size: (0, 0, 10, 10) if hwnd == 2 else None)
    assert sc.pick_window("", (800, 600)) == 2
    monkeypatch.setattr(sc, "_viewport_child", lambda hwnd, size: (0, 0, 10, 10))
    assert sc.pick_window("Place1", (800, 600)) == 1
    with pytest.raises(sc.CaptureError):
        sc.pick_window("Other", (800, 600))


def test_no_studio_window(monkeypatch) -> None:
    monkeypatch.setattr(sc, "studio_windows", lambda: [])
    with pytest.raises(sc.CaptureError):
        sc.pick_window()


class Studio:
    def __init__(self) -> None:
        self.codes: list[tuple[str, str]] = []

    def sessions(self):  # type: ignore[no-untyped-def]
        return []

    def call(self, method, params, **kw):  # type: ignore[no-untyped-def]
        self.codes.append((kw.get("context"), params["code"]))
        if "ViewportSize" in params["code"]:
            return {"returned": [800, 450, "Arena"]}
        return {"returned": [True]}


def test_tool_runs_code_then_captures_a_sheet(monkeypatch, tmp_path) -> None:
    studio = Studio()
    monkeypatch.setattr(st, "hub", lambda: studio)
    monkeypatch.setattr(
        sc, "candidate_windows",
        lambda place, viewport: [{"hwnd": 7 if (place, viewport) == ("Arena", (800.0, 450.0)) else 0, "title": "Arena"}],
    )
    monkeypatch.setattr(sc, "grab", lambda hwnd, viewport: Image.new("RGB", (800, 450)))
    monkeypatch.setattr(sc.time, "sleep", lambda s: None)
    saved = tmp_path / "shot.png"
    monkeypatch.setattr(st, "save_picture", lambda image, prefix: image.save(saved) or {"path": str(saved)})
    api = FakeApi()
    st.register_tools(api)
    out = api.tools["roblox_studio_capture"](frames=4, seconds=1, code="fire()", context="client")
    body = json.loads(out[0])
    assert body["ok"] and body["frames"] == 4 and saved.is_file()
    assert studio.codes[0] == ("client", "fire()")


def test_tool_reports_capture_errors(monkeypatch) -> None:
    monkeypatch.setattr(st, "hub", lambda: Studio())
    def fail(place, viewport):  # type: ignore[no-untyped-def]
        raise sc.CaptureError("No Roblox Studio window is open")
    monkeypatch.setattr(sc, "candidate_windows", fail)
    api = FakeApi()
    st.register_tools(api)
    out = json.loads(api.tools["roblox_studio_capture"]())
    assert out == {"ok": False, "error": "No Roblox Studio window is open"}


def test_marker_picks_the_window_painted_by_the_session(monkeypatch) -> None:
    plain = Image.new("RGB", (40, 30), (90, 120, 160))
    painted = Image.new("RGB", (40, 30), sc.MARKER)
    assert sc.shows_marker(painted) and not sc.shows_marker(plain)
    pictures = {1: plain, 2: painted, 3: plain}
    monkeypatch.setattr(sc, "grab", lambda hwnd, viewport: pictures[hwnd])
    windows = [{"hwnd": h, "title": "Place1 - Roblox Studio"} for h in (1, 2, 3)]
    assert sc.marked_window(windows, None) == 2
    pictures[3] = painted
    monkeypatch.setattr(sc, "MARK_WAIT_S", 0.0)
    monkeypatch.setattr(sc.time, "sleep", lambda s: None)
    with pytest.raises(sc.CaptureError):
        sc.marked_window(windows, None)


def test_a_player_whose_window_is_hidden_is_not_swapped_for_another(monkeypatch) -> None:
    """Two players, one window minimised: the only window left is the other player's, never return it."""
    studio = Studio()
    studio.sessions = lambda: [{"session": f"c{n}", "context": "client"} for n in (1, 2)]  # type: ignore[attr-defined]
    monkeypatch.setattr(st, "hub", lambda: studio)
    monkeypatch.setattr(sc, "candidate_windows", lambda place, viewport: [{"hwnd": 5, "title": "Arena"}])
    monkeypatch.setattr(sc, "grab", lambda hwnd, viewport: Image.new("RGB", (800, 450), (20, 20, 20)))
    monkeypatch.setattr(sc, "MARK_WAIT_S", 0.0)
    monkeypatch.setattr(sc.time, "sleep", lambda s: None)
    monkeypatch.setattr(st, "_capture_windows", {})
    api = FakeApi()
    st.register_tools(api)
    out = json.loads(api.tools["roblox_studio_capture"](context="client", session="c2"))
    assert out["ok"] is False and "minimi" in out["error"]
