"""Studio hub: auth, request/reply, sessions, and sharing one port between processes."""

from __future__ import annotations

import json
import socket
import threading
import time

import pytest
from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import connect

from backend.studio_hub import HubError, StudioHub

TOKEN = "t" * 43


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait(check, timeout: float = 5.0):  # type: ignore[no-untyped-def]
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        value = check()
        if value:
            return value
        time.sleep(0.02)
    raise AssertionError("condition not reached")


class FakeStudio:
    """The plugin's side of protocol 1."""

    def __init__(self, port: int, session: str = "s1", context: str = "edit", place: str = "Place1", answer=None):  # type: ignore[no-untyped-def]
        self.ws = connect(
            f"ws://127.0.0.1:{port}/studio", additional_headers={"Authorization": f"Bearer {TOKEN}"}
        )
        self.ws.send(json.dumps({
            "type": "hello", "protocol": 1, "plugin_version": "0.1.0", "session": session,
            "context": context, "place_name": place, "place_id": 5, "game_id": 6,
        }))
        assert json.loads(self.ws.recv(timeout=5))["type"] == "welcome"
        self.answer = answer or (lambda req: {"ok": True, "result": {"echo": req["params"], "from": session}})
        self.thread = threading.Thread(target=self._serve, daemon=True)
        self.thread.start()

    def _serve(self) -> None:
        try:
            for raw in self.ws:
                threading.Thread(target=self._reply, args=(json.loads(raw),), daemon=True).start()
        except ConnectionClosed:
            pass

    def _reply(self, req: dict) -> None:
        reply = self.answer(req)
        if reply is not None:
            try:
                self.ws.send(json.dumps({"type": "response", "id": req["id"], **reply}))
            except ConnectionClosed:
                pass

    def close(self) -> None:
        self.ws.close()


@pytest.fixture
def make_hub():  # type: ignore[no-untyped-def]
    hubs: list[StudioHub] = []

    def make(port: int, token: str = TOKEN) -> StudioHub:
        hub = StudioHub(port, token, retry_s=0.05)
        hubs.append(hub)
        hub.start()
        return hub

    yield make
    for hub in hubs:
        hub.stop()


def test_call_reaches_studio_and_returns_the_result(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    studio = FakeStudio(port)
    assert hub.call("tree", {"depth": 1}) == {"echo": {"depth": 1}, "from": "s1"}
    row = hub.sessions()[0]
    assert (row["session"], row["context"], row["place_name"]) == ("s1", "edit", "Place1")
    studio.close()
    _wait(lambda: hub.sessions() == [])


@pytest.mark.parametrize("headers", [
    {},
    {"Authorization": "Bearer wrong"},
    {"Authorization": f"Bearer {TOKEN}", "Origin": "https://evil.example"},
])
def test_connections_without_the_token_or_from_a_web_page_are_refused(make_hub, headers) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    for path in ("/studio", "/agent"):
        with pytest.raises(InvalidStatus) as err:
            connect(f"ws://127.0.0.1:{port}{path}", additional_headers=headers)
        assert err.value.response.status_code in (401, 403)


def test_studio_error_is_raised_with_its_own_text(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    FakeStudio(port, answer=lambda req: {"ok": False, "error": 'No child "Mpa" in Workspace'})
    with pytest.raises(HubError, match='No child "Mpa" in Workspace'):
        hub.call("inspect", {"path": ["Workspace", "Mpa"]})


def test_no_studio_says_what_to_do(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    with pytest.raises(HubError, match="No Studio window is connected"):
        hub.call("ping")


def test_slow_call_times_out_and_does_not_block_others(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    FakeStudio(port, answer=lambda req: None if req["method"] == "run" else {"ok": True, "result": 1})
    errors: list[str] = []

    def slow() -> None:
        try:
            hub.call("run", timeout=0.6)
        except HubError as exc:
            errors.append(str(exc))

    thread = threading.Thread(target=slow)
    thread.start()
    assert hub.call("ping", timeout=0.5) == 1
    thread.join(3)
    assert errors and "did not answer" in errors[0]


def test_studio_closing_mid_call_fails_at_once(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    studio = FakeStudio(port, answer=lambda req: None)
    threading.Timer(0.2, studio.close).start()
    start = time.monotonic()
    with pytest.raises(HubError, match="closed"):
        hub.call("run", timeout=10)
    assert time.monotonic() - start < 3


def test_context_picks_the_session_and_two_places_need_a_choice(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    FakeStudio(port, "edit-a", "edit", "A")
    FakeStudio(port, "server-a", "server", "A")
    assert hub.call("ping")["from"] == "edit-a"
    assert hub.call("ping", context="server")["from"] == "server-a"
    with pytest.raises(HubError, match="playtest"):
        hub.call("ping", context="client")
    FakeStudio(port, "edit-b", "edit", "B")
    with pytest.raises(HubError, match="edit-a.*edit-b"):
        hub.call("ping")
    assert hub.call("ping", session="edit-b")["from"] == "edit-b"


def test_reconnect_with_the_same_session_replaces_the_old_one(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    old = FakeStudio(port)
    FakeStudio(port, answer=lambda req: {"ok": True, "result": "new"})
    old.close()
    time.sleep(0.2)
    assert [s["session"] for s in hub.sessions()] == ["s1"]
    assert hub.call("ping") == "new"


def test_second_process_calls_through_the_first_and_takes_over(make_hub) -> None:
    port = _free_port()
    first = make_hub(port)
    _wait(lambda: first.role == "hub")
    second = make_hub(port)
    time.sleep(0.2)
    assert second.role == "relay"
    FakeStudio(port)
    assert second.call("tree", {"depth": 3})["echo"] == {"depth": 3}
    assert [s["session"] for s in second.sessions()] == ["s1"]
    with pytest.raises(HubError, match="playtest"):
        second.call("ping", context="server")

    first.stop()
    _wait(lambda: second.role == "hub")
    FakeStudio(port, "again")
    assert second.call("ping")["from"] == "again"


def test_port_held_by_another_program_is_reported(make_hub) -> None:
    with socket.socket() as other:
        other.bind(("127.0.0.1", 0))
        other.listen()
        hub = make_hub(other.getsockname()[1])
        time.sleep(0.2)
        with pytest.raises(HubError, match="port"):
            hub.call("ping", timeout=1)


def test_bad_hello_is_refused_with_a_reason(make_hub) -> None:
    port = _free_port()
    hub = make_hub(port)
    _wait(lambda: hub.role == "hub")
    with connect(
        f"ws://127.0.0.1:{port}/studio", additional_headers={"Authorization": f"Bearer {TOKEN}"}
    ) as ws:
        ws.send(json.dumps({"type": "hello", "protocol": 99, "session": "x", "context": "edit"}))
        with pytest.raises(ConnectionClosed) as err:
            ws.recv(timeout=5)
    assert "protocol" in str(err.value)
    assert hub.sessions() == []
