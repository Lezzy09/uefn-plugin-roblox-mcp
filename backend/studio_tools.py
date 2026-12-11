"""roblox_studio_* tools: Studio through the Ducky Studio plugin (docs/studio-link.md)."""

from __future__ import annotations

import base64
import json
import re
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

from . import anim_publish, cloud, studio_capture, studio_history, studio_install, texture_publish, ts_games
from .constants import INTENT
from .studio_hub import HubError, StudioHub

_LOCK = threading.Lock()
_HUB: StudioHub | None = None
_INDEXED = re.compile(r"(.+)\[([1-9]\d*)\]")


def hub() -> StudioHub:
    global _HUB
    with _LOCK:
        if _HUB is None:
            _HUB = StudioHub(studio_install.PORT, studio_install.link_token())
            _HUB.start()
        return _HUB


def stop_hub() -> None:
    global _HUB
    with _LOCK:
        running, _HUB = _HUB, None
    if running is not None:
        running.stop()


# -- paths ----------------------------------------------------------------------------------


def parse_path(path: Any) -> list[Any]:
    """``"Workspace.Map.Part[2]"`` or a list of names -> the protocol's path."""
    if path is None or path == "":
        return []
    if isinstance(path, str):
        text = path.strip()
        if text.startswith("["):
            try:
                return parse_path(json.loads(text))
            except ValueError as exc:
                raise HubError(f"path is not valid JSON: {text}") from exc
        names = text.split(".")
        if names[0] == "game":
            names = names[1:]
        out: list[Any] = []
        for name in names:
            found = _INDEXED.fullmatch(name)
            if not name or (name.endswith("[0]") and not found):
                raise HubError(
                    f'path "{path}" is not valid. Write Workspace.Map.Part, Part[2] for the second one, or '
                    'a list such as ["Workspace","v1.2"] when a name contains a dot.'
                )
            out.append({"name": found[1], "index": int(found[2])} if found else name)
        return out
    if isinstance(path, list):
        for part in path:
            named = isinstance(part, dict) and isinstance(part.get("name"), str)
            if not isinstance(part, str) and not named:
                raise HubError(f"path segments are names or {{name, index}}, not {part!r}")
        return path
    raise HubError(f"path must be text or a list, not {type(path).__name__}")


def show_path(path: Any) -> Any:
    """The short text form when it reads back as the same path, else the list."""
    if not isinstance(path, list):
        return path
    try:
        text = ".".join(p if isinstance(p, str) else f"{p['name']}[{p['index']}]" for p in path)
        return text if parse_path(text) == path else path
    except (HubError, KeyError, TypeError):
        return path


def _outgoing(value: Any) -> Any:
    """Copy an operation with its paths parsed."""
    if isinstance(value, list):
        return [_outgoing(v) for v in value]
    if not isinstance(value, dict):
        return value
    if value.get("t") == "Instance":
        return {"t": "Instance", "v": parse_path(value.get("v"))}
    return {k: _outgoing(v) for k, v in value.items()}


def _operation(op: Any) -> dict[str, Any]:
    if not isinstance(op, dict):
        raise HubError("each operation is an object with op")
    out = _outgoing({k: v for k, v in op.items() if k not in ("path", "parent")})
    for key in ("path", "parent"):
        if key in op:
            out[key] = parse_path(op[key])
    return out


def _incoming(value: Any) -> Any:
    if isinstance(value, list):
        return [_incoming(v) for v in value]
    if not isinstance(value, dict):
        return value
    if value.get("t") == "Instance":
        return {"t": "Instance", "v": show_path(value.get("v"))}
    return {k: show_path(v) if k == "path" else _incoming(v) for k, v in value.items()}


# -- scripts --------------------------------------------------------------------------------


def _as_list(value: Any, name: str) -> list[Any]:
    if isinstance(value, str) and value.strip():
        try:
            value = json.loads(value)
        except ValueError as exc:
            raise HubError(f"{name} is not valid JSON: {exc}") from exc
    if not isinstance(value, list) or not value:
        raise HubError(f"{name} must be a list with at least one item")
    return value


def apply_edits(source: str, edits: list[Any]) -> str:
    for number, edit in enumerate(edits, 1):
        old = edit.get("old") if isinstance(edit, dict) else None
        new = edit.get("new") if isinstance(edit, dict) else None
        if not isinstance(old, str) or not old or not isinstance(new, str):
            raise HubError(f"edit {number} needs old (text to find) and new (its replacement)")
        count = source.count(old)
        if count != 1:
            found = "was not found" if count == 0 else f"appears {count} times"
            raise HubError(f"edit {number}: old {found}. Read the script and give text that appears once. "
                           "Nothing was changed.")
        source = source.replace(old, new)
    return source


# -- status ---------------------------------------------------------------------------------

_HINTS = {
    "not_installed": "Ask the person, then roblox_studio_setup. They restart Studio once.",
    "waiting_for_studio": "Open a place in Roblox Studio. If one is open since before the install, save and "
                          "restart Studio.",
    "ready": "Ready. Start with roblox_studio_tree.",
}


def build_status() -> dict[str, Any]:
    installed = studio_install.state()
    link = hub()
    error = ""
    try:
        rows = link.sessions()
    except HubError as exc:
        rows, error = [], str(exc)
    if rows:
        state = "ready"
    elif installed["state"] == "not_installed":
        state = "not_installed"
    else:
        state = "waiting_for_studio"
    out = {"ok": state == "ready", "state": state, "hint": error or _HINTS[state], "plugin": installed,
           "sessions": rows}
    if installed["state"] == "outdated":
        out["hint"] += " A newer Studio plugin is ready: roblox_studio_setup, then restart Studio."
    return out


PLAY_WAIT_S = 60.0


MAX_PLAYERS = 8
PLAYER_NAME_WAIT_S = 20.0
# Only the name: waiting for the place to load or the window to draw (capture does that) left players unnamed.
_PLAYER_NAME = "local p = game:GetService('Players').LocalPlayer return p and p.Name or ''"


def _wait_for_play(running: bool, players: int = 1) -> dict[str, Any]:
    """Wait until the server and ``players`` clients are connected (or, when stopping, all are gone)."""
    deadline = time.monotonic() + PLAY_WAIT_S
    while True:
        rows = hub().sessions()
        servers = sum(1 for r in rows if r["context"] == "server")
        clients = [r for r in rows if r["context"] == "client"]
        if running and servers == 1 and len(clients) >= players:
            return {"playing": True, "sessions": rows, "players": _player_sessions(clients)}
        if not running and servers == 0 and not clients:
            return {"playing": False, "sessions": rows}
        if time.monotonic() > deadline:
            want = "start" if running else "stop"
            raise HubError(f"The playtest did not {want} within {PLAY_WAIT_S:g} s. Look at Studio: a dialog may be open.")
        time.sleep(0.1)


# session that started a playtest -> its server session, so "stop" takes the same session as "start".
_play_servers: dict[str, str] = {}


def _server_of(session: str) -> str:
    """The server session to stop: the one given, the one this session started, or the only one."""
    servers = [r["session"] for r in hub().sessions() if r["context"] == "server"]
    if session in servers:
        return session
    if _play_servers.get(session) in servers:
        return _play_servers[session]
    if len(servers) == 1:
        return servers[0]
    return session


def _player_sessions(clients: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Which player each client session is: pass that session to the other tools to act as this player."""
    deadline = time.monotonic() + PLAYER_NAME_WAIT_S

    def name_of(session: str) -> dict[str, str]:
        problem = "the client has no player yet"
        while True:
            try:
                answer = hub().call("run", {"code": _PLAYER_NAME}, context="client", session=session, timeout=10)
                returned = answer.get("returned") if isinstance(answer, dict) else None
                if returned and returned[0]:
                    return {"player": str(returned[0]), "session": session}
            except HubError as exc:
                problem = str(exc)
            if time.monotonic() > deadline:
                return {"player": "", "session": session, "error": f"Could not name this player: {problem}"}
            time.sleep(0.25)

    with ThreadPoolExecutor(max_workers=MAX_PLAYERS) as pool:
        out = list(pool.map(name_of, [row["session"] for row in clients]))
    return sorted(out, key=lambda r: (not r["player"], r["player"]))


# -- tools ----------------------------------------------------------------------------------


def _answer(fn: Callable[[], Any]) -> str:
    try:
        result = fn()
    except (HubError, studio_install.InstallError, ts_games.GameError, OSError) as exc:
        return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)
    body = _incoming(result)
    if not isinstance(body, dict):
        body = {"result": body}
    return json.dumps({"ok": True, **body}, ensure_ascii=False, default=str)


# Serialize in Studio itself: Roblox only accepts animation .rbxm files that Studio wrote.
_SERIALIZE = """
local names = game:GetService("HttpService"):JSONDecode(%s)
local inst = game
for _, n in names do
	local child = inst:FindFirstChild(n)
	if child == nil then error("not found: " .. inst:GetFullName() .. "." .. n) end
	inst = child
end
if not (inst:IsA("KeyframeSequence") or inst:IsA("CurveAnimation")) then
	error(inst:GetFullName() .. " is a " .. inst.ClassName .. ", not a KeyframeSequence or CurveAnimation")
end
local raw = game:GetService("SerializationService"):SerializeInstancesAsync({ inst })
return buffer.tostring(game:GetService("EncodingService"):Base64Encode(raw)), game.CreatorType.Name, tostring(game.CreatorId)
"""


def serialize_code(path: Any) -> str:
    names: list[str] = []
    for part in parse_path(path):
        if isinstance(part, dict):
            if part.get("index", 1) != 1:
                raise HubError("give the animation a unique name instead of an index")
            part = part["name"]
        names.append(str(part))
    if not names:
        raise HubError("path to the animation is required, e.g. ReplicatedStorage.Anims.Thunder")
    return _SERIALIZE % json.dumps(json.dumps(names))


def owner_group(creator_type: Any, creator_id: Any) -> str:
    """The group that owns the open game, if any: its animations must belong to that group to play."""
    if creator_type == "Group" and str(creator_id) not in ("", "0"):
        return str(creator_id)
    return ""


def serialize_in_studio(ask: Callable[..., Any], path: Any, session: str) -> tuple[str, str]:
    """Studio serializes the animation; returns it (base64) and the owning group of the open game, if any."""
    reply = ask("run", {"code": serialize_code(path), "timeout": 60}, "edit", session, 70.0)
    returned = reply.get("returned") if isinstance(reply, dict) else None
    if not isinstance(returned, list) or not returned or not isinstance(returned[0], str) or returned[0] == "":
        raise HubError(f"Studio did not return the animation: {reply}")
    group = owner_group(returned[1], returned[2]) if len(returned) >= 3 else ""
    return returned[0], group


def publish_animation(encoded: str, name: str, group_id: str = "") -> dict[str, Any]:
    """Upload a Studio-serialized animation and wait for its asset id."""
    data = base64.b64decode(encoded)
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / f"{re.sub(r'[^A-Za-z0-9_-]+', '_', name) or 'animation'}.rbxm"
        file.write_bytes(data)
        op = cloud.upload_asset(str(file), display_name=name, asset_type="Animation", group_id=group_id)
    response = cloud.wait_operation(op)
    asset_id = str(response.get("assetId", ""))
    if not asset_id:
        raise cloud.CloudError("Roblox returned no asset id", detail=response)
    return {"asset_id": asset_id, "content": f"rbxassetid://{asset_id}", "bytes": len(data)}


# A full-view colour the capture looks for, to tell apart client windows that look alike (a multiplayer test).
_MARK_CODE = """
local player = game:GetService("Players").LocalPlayer
local gui = Instance.new("ScreenGui")
gui.Name = "DuckyCaptureMarker"
gui.IgnoreGuiInset = true
gui.DisplayOrder = 2147483647
local fill = Instance.new("Frame")
fill.Size = UDim2.fromScale(1, 1)
fill.BackgroundColor3 = Color3.fromRGB(%d, %d, %d)
fill.BorderSizePixel = 0
fill.Parent = gui
gui.Parent = player:WaitForChild("PlayerGui")
game:GetService("RunService").RenderStepped:Wait()
game:GetService("RunService").RenderStepped:Wait()
return true
""" % studio_capture.MARKER
_UNMARK_CODE = """
local player = game:GetService("Players").LocalPlayer
local gui = player and player:FindFirstChildOfClass("PlayerGui") and player.PlayerGui:FindFirstChild("DuckyCaptureMarker")
if gui then gui:Destroy() end
return true
"""
# session -> the Studio window found for it, so the marker shows once per session.
_capture_windows: dict[str, int] = {}

# A client window that just opened has a 1x1 view for a moment: wait until it draws.
_VIEW_CODE = """
local started = os.clock()
local size = Vector2.zero
repeat
    local camera = workspace.CurrentCamera
    size = camera and camera.ViewportSize or Vector2.zero
    if size.X > 2 then break end
    task.wait(0.1)
until os.clock() - started > 8
return size.X, size.Y, game.Name
"""


def save_picture(image: Any, prefix: str) -> dict[str, Any]:
    """PNG in the chat's attachments (Ducky's own folder for agent pictures)."""
    import io

    out = io.BytesIO()
    image.save(out, "PNG")
    try:
        from backend.plugin_api import save_capture_for_agents
    except ImportError:  # app older than backend.plugin_api
        from frontend.ui_web.tool_captures import save_capture_for_agents
    saved = save_capture_for_agents(out.getvalue(), prefix=prefix)
    if not saved.get("ok"):
        raise HubError(str(saved.get("error") or "The picture was not saved: no active chat."))
    return saved


def register_tools(api: Any) -> None:
    def tool(name: str) -> Any:
        return api.tool(name=name, intent=INTENT, listener=False)

    def ask(method: str, params: dict[str, Any], context: str, session: str, timeout: float = 30.0) -> Any:
        return hub().call(method, params, context=context, session=session or None, timeout=timeout)

    @tool("roblox_studio_status")
    def roblox_studio_status() -> str:
        """Ducky Studio link: plugin installed or not, connected places and playtest sessions."""
        return _answer(build_status)

    @tool("roblox_studio_setup")
    def roblox_studio_setup(action: str = "install") -> str:
        """Install (or action="uninstall") the Ducky Studio plugin in Roblox Studio. Ask the person first: it lets agents read and change the open place. Studio must be restarted after."""

        def go() -> Any:
            if action == "install":
                return studio_install.install()
            if action == "uninstall":
                return studio_install.uninstall()
            raise HubError('action is "install" or "uninstall"')

        return _answer(go)

    @tool("roblox_studio_tree")
    def roblox_studio_tree(
        path: str | list[Any] = "", depth: int = 2, class_name: str = "", name_contains: str = "",
        limit: int = 200, context: str = "edit", session: str = "",
    ) -> str:
        """List instances under path ("Workspace.Map"; empty = the whole place). class_name (IsA) or name_contains searches and returns matches only. context: edit, or server / client during a playtest."""

        def go() -> Any:
            params: dict[str, Any] = {"path": parse_path(path), "depth": depth, "limit": limit}
            if class_name:
                params["class_name"] = class_name
            if name_contains:
                params["name_contains"] = name_contains
            return ask("tree", params, context, session)

        return _answer(go)

    @tool("roblox_studio_inspect")
    def roblox_studio_inspect(
        path: str | list[Any], properties: list[str] | None = None, context: str = "edit", session: str = ""
    ) -> str:
        """Properties, attributes, tags and child count of one instance. properties limits which are read."""

        def go() -> Any:
            params: dict[str, Any] = {"path": parse_path(path)}
            if properties:
                params["properties"] = properties
            return ask("inspect", params, context, session)

        return _answer(go)

    @tool("roblox_studio_select")
    def roblox_studio_select(paths: list[Any] | None = None, session: str = "") -> str:
        """What the person has selected in Studio. With paths, select those instances ([] clears)."""

        def go() -> Any:
            params = {} if paths is None else {"paths": [parse_path(p) for p in paths]}
            return ask("selection", params, "edit", session)

        return _answer(go)

    @tool("roblox_studio_script_read")
    def roblox_studio_script_read(
        path: str | list[Any], start_line: int = 1, end_line: int = 0, session: str = ""
    ) -> str:
        """Source of a Script, LocalScript or ModuleScript, unsaved editor text included. end_line 0 = to the end."""

        def go() -> Any:
            out = ask("script_read", {"path": parse_path(path)}, "edit", session)
            if start_line > 1 or end_line > 0:
                first = max(1, start_line)
                rows = str(out["source"]).split("\n")[first - 1 : end_line if end_line > 0 else None]
                out = {**out, "source": "\n".join(rows), "start_line": first}
            return out

        return _answer(go)

    @tool("roblox_studio_script_edit")
    def roblox_studio_script_edit(
        path: str | list[Any], edits: list[dict[str, str]] | None = None, source: str | None = None,
        restore: int = 0, session: str = "",
    ) -> str:
        """Change an existing script: edits [{old, new}] where old appears exactly once, or source for the whole text. Studio's Ctrl+Z does not cover script code: restore=1 puts back the text before the last change made here, 2 the one before. Create a script with roblox_studio_edit."""

        def go() -> Any:
            where = parse_path(path)
            if (edits is not None) + (source is not None) + (restore > 0) != 1:
                raise HubError("Give one of edits, source or restore.")
            live = ask("script_read", {"path": where}, "edit", session)["source"]
            place = ask("ping", {}, "edit", session)
            if edits is not None:
                wanted = apply_edits(live, _as_list(edits, "edits"))
            elif source is not None:
                wanted = source
            else:
                old = studio_history.load(place, where, restore)
                if old is None:
                    raise HubError(f"Only {studio_history.count(place, where)} older versions of this script are kept.")
                wanted = old
            if wanted == live:
                return {"path": where, "changed": False}
            # Saved first: if the disk refuses, the script is left alone.
            studio_history.save(place, where, live)
            out = ask("script_write", {"path": where, "source": wanted, "expected_source": live}, "edit", session)
            return {**out, "changed": True, "undo": "restore=1"}

        return _answer(go)

    @tool("roblox_studio_edit")
    def roblox_studio_edit(
        operations: list[dict[str, Any]], label: str = "Ducky change", context: str = "edit", session: str = ""
    ) -> str:
        """Build or change instances in one batch and one undo step; if one operation fails, nothing changes. Ops: create {parent, class, name, properties, attributes, tags, children}, set {path, properties, attributes, tags_add, tags_remove}, move {path, parent}, clone {path, parent, name}, delete {path}. Values: plain JSON, enum as "Wood", else {"t":"Vector3","v":[0,5,0]} (Vector2, CFrame, Color3 0-1, UDim, UDim2, BrickColor, NumberRange, Instance)."""

        def go() -> Any:
            ops = [_operation(op) for op in _as_list(operations, "operations")]
            return ask("edit", {"label": label or "Ducky change", "operations": ops}, context, session, 120.0)

        return _answer(go)

    @tool("roblox_studio_run")
    def roblox_studio_run(
        code: str, context: str = "edit", timeout: int = 30, in_game: bool = False, session: str = ""
    ) -> str:
        """Run Luau in Studio (compile TypeScript first). Returns its return values and prints. For what the other tools do not cover; one undo step in edit. in_game=true (playtest, client or server) runs it inside the game itself, as a LocalScript in the player or a Script: require() gives the game's own modules with their state, so it can start an attack or read the game's data. Without it, code runs in the plugin and required modules are separate copies."""

        def go() -> Any:
            wait = max(1, min(int(timeout), 300))
            params: dict[str, Any] = {"code": code, "timeout": wait}
            if in_game:
                params["in_game"] = True
            return ask("run", params, context, session, wait + 10.0)

        return _answer(go)

    @tool("roblox_studio_playtest")
    def roblox_studio_playtest(action: str, players: int = 1, session: str = "") -> str:
        """action="start" plays the open place and waits until it runs; "stop" ends it. While it runs, use context="server" or "client" in the other tools. players=2..8 starts a real multiplayer test (a server and one Studio window per player): the answer lists each player's client session, pass it as session to act as that player."""

        def go() -> Any:
            if action == "start":
                count = max(1, min(MAX_PLAYERS, int(players)))
                ask("play_start", {"players": count}, "edit", session)
                started = _wait_for_play(True, count)
                for row in started["sessions"]:
                    if row["context"] == "server":
                        _play_servers[session] = row["session"]
                return started
            if action == "stop":
                ask("play_stop", {}, "server", _server_of(session))
                return _wait_for_play(False)
            raise HubError('action is "start" or "stop"')

        return _answer(go)

    @tool("roblox_studio_console")
    def roblox_studio_console(
        after: int = 0, limit: int = 100, level: str = "", context: str = "edit", session: str = ""
    ) -> str:
        """Studio output. Pass the last_seq you got as after to read only new lines. level: output, info, warning, error."""

        def go() -> Any:
            params: dict[str, Any] = {"after": after, "limit": limit}
            if level:
                params["level"] = level
            return ask("console", params, context, session)

        return _answer(go)

    @tool("roblox_animation_publish")
    def roblox_animation_publish(path: Any, name: str, group_id: str = "", session: str = "") -> str:
        """Publish a KeyframeSequence or CurveAnimation from the open place as a Roblox Animation; returns its id. Needs the Open Cloud key (Ducky > Settings > Roblox) with asset read+write. Roblox plays an animation only in games of its owner: it goes to the group that owns the open game, else to the key's account; group_id forces a group."""

        def go() -> Any:
            encoded, owner = serialize_in_studio(ask, path, session)
            return publish_animation(encoded, name, group_id or owner)

        try:
            return _answer(go)
        except cloud.CloudError as exc:
            return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)

    @api.tool(name="roblox_studio_capture", intent=INTENT, listener=False)
    def roblox_studio_capture(
        frames: int = 1, seconds: float = 2.0, code: str = "", context: str = "client", columns: int = 4,
        in_game: bool = True, session: str = "",
    ) -> Any:
        """See Studio's 3D view. frames=1: one picture. frames>1: that many pictures (24 at most) spread over seconds, as one sheet with the time of each: check an effect or an animation frame by frame. code runs first in context, inside the game during a playtest (require gives the game's modules, as in run with in_game), and must return at once: put what lasts in task.spawn. In a multiplayer test pass the player's client session. Works while another window covers Studio. Windows only for now."""

        def go() -> Any:
            if code:
                params: dict[str, Any] = {"code": code, "timeout": 10}
                if in_game and context != "edit":
                    params["in_game"] = True
                ran = ask("run", params, context, session, 15.0)
                if isinstance(ran, dict) and ran.get("ok") is False:
                    raise HubError(f"code failed: {ran.get('error')}")
            view = ask("run", {"code": _VIEW_CODE, "timeout": 12}, context, session, 17.0)
            returned = view.get("returned") if isinstance(view, dict) else None
            viewport = (float(returned[0]), float(returned[1])) if isinstance(returned, list) and len(returned) >= 3 else None
            if viewport and viewport[0] <= 2:
                raise studio_capture.CaptureError(
                    "This Studio window has not drawn its 3D view yet (minimized, or still opening). "
                    "Restore the window, then capture again."
                )
            place = str(returned[2]) if viewport else ""
            hwnd = _capture_window(place, viewport, context, session)
            count = max(1, min(int(frames), 24))
            if count == 1:
                picture = studio_capture.grab(hwnd, viewport)
            else:
                span = max(0.1, min(float(seconds), 20.0))
                picture = studio_capture.contact_sheet(studio_capture.sequence(hwnd, viewport, count, span), columns)
            saved = save_picture(picture, "roblox_studio")
            return {"path": saved.get("path"), "width": picture.width, "height": picture.height, "frames": count}

        try:
            text = _answer(go)
        except studio_capture.CaptureError as exc:
            return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)
        path = str(json.loads(text).get("path") or "")
        if path and Path(path).is_file():
            from mcp.server.fastmcp import Image

            return [text, Image(path=path)]
        return text

    def _capture_window(place: str, viewport: tuple[float, float] | None, context: str, session: str) -> int:
        windows = studio_capture.candidate_windows(place, viewport)
        players = sum(1 for row in hub().sessions() if row["context"] == "client") if context == "client" else 0
        # With several players, one look-alike window left may be another player's (theirs is minimised): check it.
        if len(windows) == 1 and players <= 1:
            return int(windows[0]["hwnd"])
        if context != "client":
            return studio_capture.pick_window(place, viewport)
        known = _capture_windows.get(session)
        if session and known in {w["hwnd"] for w in windows}:
            return int(known)
        ask("run", {"code": _MARK_CODE, "timeout": 5}, context, session, 10.0)
        try:
            hwnd = studio_capture.marked_window(windows, viewport)
        finally:
            ask("run", {"code": _UNMARK_CODE, "timeout": 5}, context, session, 10.0)
        studio_capture.wait_unmarked(hwnd, viewport)
        if session:
            _capture_windows[session] = hwnd
        return hwnd

    @tool("roblox_ts_publish_animations")
    def roblox_ts_publish_animations(project: str, group_id: str = "", session: str = "") -> str:
        """Publish every attack animation of a TypeScript game as real Roblox Animations (R6 and R15) and write their ids into its shared/animations.ts. The game must be compiled and sent first (roblox_ts_build); rebuild after. Needs the Open Cloud key with asset read+write; they go to the group that owns the open game, else to the key's account."""

        def go() -> Any:
            file = Path(project) / anim_publish.ANIMATIONS_FILE
            if not file.is_file():
                raise HubError(f"{file} not found: is {project} a game made with roblox_ts_create?")
            source = file.read_text(encoding="utf-8")
            names = anim_publish.animation_names(source)
            reply = ask("run", {"code": anim_publish.export_code(names), "timeout": 120}, "edit", session, 130.0)
            returned = reply.get("returned") if isinstance(reply, dict) else None
            if not isinstance(returned, list) or not returned or not isinstance(returned[0], str):
                raise HubError(f"Studio could not export the animations: {reply}")
            exported = json.loads(returned[0])
            owner = group_id or owner_group(exported.get("creatorType"), exported.get("creatorId"))
            ids: dict[str, dict[str, str]] = {}
            published: list[dict[str, Any]] = []
            try:
                for item in exported.get("made", []):
                    name, rig = str(item["name"]), str(item["rig"])
                    encoded, _ = serialize_in_studio(ask, anim_publish.sequence_path(name, rig), session)
                    result = publish_animation(encoded, f"{name} {rig}", owner)
                    ids.setdefault(name, {})[rig] = result["asset_id"]
                    published.append({"animation": name, "rig": rig, "id": result["asset_id"]})
            finally:
                if ids:
                    file.write_text(anim_publish.set_ids(source, ids), encoding="utf-8", newline="\n")
                ask("run", {"code": anim_publish.CLEANUP_CODE, "timeout": 30}, "edit", session, 40.0)
            return {
                "published": published,
                "owner": f"group {owner}" if owner else "the key's account",
                "next": "Rebuild the game (roblox_ts_build) so it plays them.",
            }

        try:
            return _answer(go)
        except (cloud.CloudError, anim_publish.AnimationsFileError) as exc:
            return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)

    @tool("roblox_ts_publish_textures")
    def roblox_ts_publish_textures(project: str, group_id: str = "", again: bool = False) -> str:
        """Publish the effect textures of a TypeScript game (its textures/ PNGs) as Roblox images and write their ids into src/client/vfx/textureIds.ts, so they work in every published game. Skips the ones already published unless again=true. Needs the Open Cloud key with asset read+write. Rebuild after."""

        def go() -> Any:
            root = Path(project)
            file = root / texture_publish.IDS_FILE
            if not file.is_file():
                raise HubError(f"{file} not found: is {project} a game made with roblox_ts_create?")
            source = file.read_text(encoding="utf-8")
            todo = texture_publish.pending(root, source, again)
            ids: dict[str, str] = {}
            try:
                for name, png in todo:
                    op = cloud.upload_asset(str(png), display_name=f"VFX {name}", asset_type="Image", group_id=group_id)
                    asset_id = str(cloud.wait_operation(op).get("assetId", ""))
                    if not asset_id:
                        raise cloud.CloudError(f"Roblox returned no id for {name}")
                    ids[name] = asset_id
            finally:
                if ids:
                    file.write_text(texture_publish.set_ids(source, ids), encoding="utf-8", newline="\n")
            return {
                "published": ids,
                "skipped": [n for n in texture_publish.texture_names(source) if n not in ids],
                "next": "Rebuild the game (roblox_ts_build). Roblox reviews new images first: until then the game uses its own copy.",
            }

        try:
            return _answer(go)
        except (cloud.CloudError, texture_publish.TexturesFileError) as exc:
            return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)

    @tool("roblox_ts_create")
    def roblox_ts_create(name: str, folder: str = "") -> str:
        """Create a new Roblox game in TypeScript from the Ducky template: a small finished game with a UI kit (React), sounds, animations, saving, shop and settings, made to be changed. folder: where to put it (default Documents/Roblox). Takes about 30 s. Read the skill roblox/ts_games before editing."""
        return _answer(lambda: ts_games.create(name, folder))

    @tool("roblox_ts_build")
    def roblox_ts_build(project: str, sync: bool = True, session: str = "") -> str:
        """Compile a TypeScript game (project = its full folder path) and send it to the open place. Compile errors come back with file and line, and nothing is sent. sync=false only checks."""

        def send(params: dict[str, Any]) -> Any:
            return ask("sync", params, "edit", session, 120.0)

        return _answer(lambda: ts_games.build(project, send if sync else None))

    @tool("roblox_sound_search")
    def roblox_sound_search(query: str, music: bool = False, max_seconds: int = 0, limit: int = 10, session: str = "") -> str:
        """Find sounds a game may use, checked that they load. Effects come only from the catalogues of Roblox and Pro Sound Effects. English words work best ("coin", "whoosh"). Use the id as rbxassetid://<id>."""

        def go() -> Any:
            params: dict[str, Any] = {"query": query, "music": music, "limit": limit}
            if max_seconds > 0:
                params["max_seconds"] = max_seconds
            return ask("sounds", params, "edit", session, 60.0)

        return _answer(go)
