"""The local hub between Ducky and the Ducky Studio plugin (docs/studio-link.md).

Ducky loads this plugin in several processes. The first to bind the port is the hub and holds
the Studio connections; the others relay their calls through it and keep trying to bind, so one
of them takes over when the hub's process exits.
"""

from __future__ import annotations

import hmac
import itertools
import json
import logging
import socket
import threading
import time
from http import HTTPStatus
from typing import Any

log = logging.getLogger("uefn.plugin.roblox-mcp.studio")

PROTOCOL = 1
CONTEXTS = ("edit", "server", "client")
MAX_MESSAGE = 64 * 1024 * 1024  # a whole place's scripts fit; a runaway reply does not
HELLO_TIMEOUT_S = 10.0
CALL_TIMEOUT_S = 30.0


class HubError(RuntimeError):
    """A failure the agent can read and act on."""


class _Session:
    def __init__(self, ws: Any, hello: dict[str, Any]) -> None:
        self.ws = ws
        self.id = str(hello["session"])
        self.context = str(hello["context"])
        self.info = {
            "session": self.id,
            "context": self.context,
            "place_name": str(hello.get("place_name") or ""),
            "place_id": hello.get("place_id") or 0,
            "game_id": hello.get("game_id") or 0,
            "plugin_version": str(hello.get("plugin_version") or ""),
        }
        self._ids = itertools.count(1)
        self._lock = threading.Lock()
        self._waiting: dict[str, tuple[threading.Event, dict[str, Any]]] = {}
        self._closed = False

    def call(self, method: str, params: dict[str, Any], timeout: float) -> Any:
        done, box = threading.Event(), {}
        with self._lock:
            if self._closed:
                raise HubError("Studio closed the connection. Open the place again, then retry.")
            rid = str(next(self._ids))
            self._waiting[rid] = (done, box)
        try:
            try:
                self.ws.send(json.dumps({"type": "request", "id": rid, "method": method, "params": params}))
            except Exception as exc:
                raise HubError("Studio closed the connection before the request was sent.") from exc
            if not done.wait(timeout):
                raise HubError(
                    f"Studio did not answer {method} within {timeout:g} s. It may be busy, showing a "
                    "dialog, or still working: check the place before sending the change again."
                )
        finally:
            with self._lock:
                self._waiting.pop(rid, None)
        if box.get("ok") is True:
            return box.get("result")
        raise HubError(str(box.get("error") or f"{method} failed in Studio"))

    def on_message(self, message: Any) -> None:
        if not isinstance(message, dict) or message.get("type") != "response":
            return
        with self._lock:
            waiter = self._waiting.get(str(message.get("id")))
        if waiter:
            waiter[1].update(message)
            waiter[0].set()

    def fail_all(self) -> None:
        with self._lock:
            self._closed = True
            waiters = list(self._waiting.values())
        for done, box in waiters:
            if not done.is_set():
                box.update({"ok": False, "error": "Studio closed the connection during the call. "
                            "The change may be partly done: check the place."})
                done.set()


class StudioHub:
    def __init__(self, port: int, token: str, *, retry_s: float = 2.0) -> None:
        if not token:
            raise ValueError("the hub needs a token")
        self.port = port
        self._token = token
        self._retry_s = retry_s
        self._lock = threading.Lock()
        self._sessions: dict[str, _Session] = {}
        self._server: Any = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    # -- life cycle -------------------------------------------------------------------------

    @property
    def role(self) -> str:
        if self._thread is None:
            return "stopped"
        return "hub" if self._server is not None else "relay"

    def start(self) -> None:
        if self._thread is not None:
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, daemon=True, name="roblox-studio-hub")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        with self._lock:
            server, sessions = self._server, list(self._sessions.values())
        if server is not None:
            server.shutdown()
        for session in sessions:
            try:
                session.ws.close(1001, "Ducky is closing")
            except Exception:
                pass
        thread = self._thread
        if thread and thread is not threading.current_thread():
            thread.join(timeout=5)
        self._thread = None

    def _run(self) -> None:
        from websockets.sync.server import serve

        while not self._stop.is_set():
            sock = self._bind()
            if sock is None:
                self._stop.wait(self._retry_s)
                continue
            try:
                server = serve(
                    self._handle, sock=sock, process_request=self._check, compression=None, close_timeout=2,
                    max_size=MAX_MESSAGE,
                    # Studio stops answering pings while it loads or runs a long script. A dead
                    # Studio closes the loopback socket anyway.
                    ping_interval=None,
                    logger=logging.getLogger("uefn.plugin.roblox-mcp.studio.ws"),
                )
            except Exception as exc:
                sock.close()
                log.warning("studio hub did not start: %s", exc)
                self._stop.wait(self._retry_s)
                continue
            with self._lock:
                self._server = server
            try:
                if not self._stop.is_set():
                    server.serve_forever()
            finally:
                with self._lock:
                    self._server = None
                sock.close()

    def _bind(self) -> socket.socket | None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        # Windows lets two programs share a port unless the first one asks for it alone.
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", self.port))
            sock.listen()
        except OSError:
            sock.close()
            return None
        return sock

    # -- connections ------------------------------------------------------------------------

    def _check(self, connection: Any, request: Any) -> Any:
        if request.headers.get("Origin"):
            return connection.respond(HTTPStatus.FORBIDDEN, "web pages cannot use this port\n")
        sent = str(request.headers.get("Authorization") or "")
        if not hmac.compare_digest(sent.encode(), f"Bearer {self._token}".encode()):
            return connection.respond(HTTPStatus.UNAUTHORIZED, "wrong token\n")
        if request.path not in ("/studio", "/agent"):
            return connection.respond(HTTPStatus.NOT_FOUND, "unknown path\n")
        return None

    def _handle(self, ws: Any) -> None:
        try:
            if ws.request.path == "/studio":
                self._serve_studio(ws)
            else:
                self._serve_agent(ws)
        except Exception as exc:
            from websockets.exceptions import ConnectionClosed

            if not isinstance(exc, ConnectionClosed):
                log.warning("studio hub connection failed: %s", exc)

    def _serve_studio(self, ws: Any) -> None:
        hello = _loads(ws.recv(timeout=HELLO_TIMEOUT_S))
        problem = _hello_problem(hello)
        if problem:
            ws.close(1008, problem)
            return
        session = _Session(ws, hello)
        with self._lock:
            old = self._sessions.get(session.id)
            self._sessions[session.id] = session
        if old is not None:
            old.fail_all()
            old.ws.close(1000, "replaced by a newer connection")
        try:
            ws.send(json.dumps({"type": "welcome", "protocol": PROTOCOL}))
            for raw in ws:
                session.on_message(_loads(raw))
        finally:
            session.fail_all()
            with self._lock:
                if self._sessions.get(session.id) is session:
                    del self._sessions[session.id]

    def _serve_agent(self, ws: Any) -> None:
        """One call from another Ducky process."""
        ask = _loads(ws.recv(timeout=HELLO_TIMEOUT_S)) or {}
        try:
            if ask.get("op") == "sessions":
                result: Any = self._local_sessions()
            else:
                result = self._local_call(
                    str(ask.get("method") or ""), ask.get("params") or {}, session=ask.get("session"),
                    context=str(ask.get("context") or "edit"),
                    timeout=float(ask.get("timeout") or CALL_TIMEOUT_S),
                )
            reply = {"ok": True, "result": result}
        except HubError as exc:
            reply = {"ok": False, "error": str(exc)}
        ws.send(json.dumps(reply))

    # -- calls ------------------------------------------------------------------------------

    def sessions(self) -> list[dict[str, Any]]:
        if self._server is not None:
            return self._local_sessions()
        return self._relay({"op": "sessions"}, CALL_TIMEOUT_S)

    def call(
        self,
        method: str,
        params: dict[str, Any] | None = None,
        *,
        session: str | None = None,
        context: str = "edit",
        timeout: float = CALL_TIMEOUT_S,
    ) -> Any:
        if self._server is not None:
            return self._local_call(method, params or {}, session=session, context=context, timeout=timeout)
        ask = {"op": "call", "method": method, "params": params or {}, "session": session,
               "context": context, "timeout": timeout}
        return self._relay(ask, timeout)

    def _local_sessions(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(s.info) for s in self._sessions.values()]

    def _local_call(
        self, method: str, params: dict[str, Any], *, session: str | None, context: str, timeout: float
    ) -> Any:
        return self._pick(session, context).call(method, params, timeout)

    def _pick(self, session: str | None, context: str) -> _Session:
        with self._lock:
            live = list(self._sessions.values())
        if not live:
            raise HubError(
                "No Studio window is connected. Open a place in Roblox Studio; if the Ducky Studio "
                "plugin is not installed yet, use roblox_studio_setup, then restart Studio."
            )
        if session:
            for row in live:
                if row.id == session:
                    return row
            raise HubError(f"Studio session {session} is gone. Call roblox_studio_status for the live ones.")
        if context not in CONTEXTS:
            raise HubError(f"context must be one of {', '.join(CONTEXTS)}")
        rows = [row for row in live if row.context == context]
        if not rows:
            if context == "edit":
                raise HubError("No Studio window in edit mode is connected.")
            raise HubError(f"No {context} session: it exists only while a playtest runs.")
        if len(rows) > 1:
            names = ", ".join(sorted(f"{r.id} ({r.info['place_name']})" for r in rows))
            raise HubError(f"Several {context} sessions are open. Pass session. Sessions: {names}")
        return rows[0]

    def _relay(self, ask: dict[str, Any], timeout: float) -> Any:
        from websockets.sync.client import connect

        if self._thread is None:
            raise HubError("The Studio hub is stopped.")
        # The hub's process may have just exited: give this process time to take its place.
        deadline = time.monotonic() + min(timeout, self._retry_s * 2 + 1)
        while True:
            try:
                ws = connect(
                    f"ws://127.0.0.1:{self.port}/agent",
                    additional_headers={"Authorization": f"Bearer {self._token}"},
                    compression=None, max_size=MAX_MESSAGE, open_timeout=3, ping_interval=None, proxy=None,
                )
                break
            except Exception as exc:
                if self._server is not None:
                    if ask["op"] == "sessions":
                        return self._local_sessions()
                    return self._local_call(ask["method"], ask["params"], session=ask["session"],
                                            context=ask["context"], timeout=timeout)
                if time.monotonic() >= deadline:
                    raise HubError(
                        f"Local port {self.port} is held by another program or an older Ducky "
                        "process. Close Ducky completely, open it again, then retry."
                    ) from exc
                time.sleep(0.1)
        try:
            with ws:
                ws.send(json.dumps(ask))
                reply = _loads(ws.recv(timeout=timeout + 5)) or {}
        except Exception as exc:
            raise HubError("The Ducky process holding the Studio connection stopped during the call. "
                           "Check the place, then retry.") from exc
        if reply.get("ok") is True:
            return reply.get("result")
        raise HubError(str(reply.get("error") or "the Studio hub refused the call"))


def _loads(raw: Any) -> Any:
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


def _hello_problem(hello: Any) -> str:
    if not isinstance(hello, dict) or hello.get("type") != "hello":
        return "expected hello"
    if hello.get("protocol") != PROTOCOL:
        return f"protocol {PROTOCOL} needed: reinstall the Ducky Studio plugin"
    if not str(hello.get("session") or "").strip() or hello.get("context") not in CONTEXTS:
        return "hello needs session and context"
    return ""
