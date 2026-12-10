#!/usr/bin/env python3
"""Check the Studio link against a real Roblox Studio.

Opens nothing by itself: open a place file whose name starts with DuckySmoke, with the Ducky
Studio plugin installed, then run ``py scripts/studio_smoke.py``. Any other place is refused,
because the checks create and delete instances.
"""

from __future__ import annotations

import json
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend import studio_history, studio_tools  # noqa: E402

HISTORY = tempfile.TemporaryDirectory()
studio_history._root = lambda: Path(HISTORY.name)


class Api:
    def __init__(self) -> None:
        self.tools: dict[str, Any] = {}

    def tool(self, **kw: Any) -> Any:
        return lambda fn: self.tools.setdefault(kw["name"], fn)


API = Api()
studio_tools.register_tools(API)
FAILED: list[str] = []


def use(name: str, *args: Any, **kw: Any) -> dict[str, Any]:
    return json.loads(API.tools[f"roblox_studio_{name}"](*args, session=SESSION, **kw))


def check(name: str, passed: bool, detail: Any = "") -> None:
    print(("PASS " if passed else "FAIL ") + name + ("" if passed else f"  -> {str(detail)[:600]}"))
    if not passed:
        FAILED.append(name)


def v3(*v: float) -> dict[str, Any]:
    return {"t": "Vector3", "v": list(v)}


def undo() -> None:
    use("run", 'game:GetService("ChangeHistoryService"):Undo()')


SESSION = ""
for _ in range(60):
    rows = [r for r in studio_tools.build_status()["sessions"]
            if r["context"] == "edit" and r["place_name"].startswith("DuckySmoke")]
    if rows:
        SESSION = rows[0]["session"]
        break
    time.sleep(1)
else:
    sys.exit("no DuckySmoke place connected")
print("session", rows[0])

out = use("tree", depth=1)
names = [i["name"] for i in out.get("items", [])]
check("tree lists services", out["ok"] and "Workspace" in names and "ServerScriptService" in names, out)

out = use("edit", label="Smoke build", operations=[
    {"op": "create", "parent": "Workspace", "class": "Model", "name": "Smoke", "attributes": {"Level": 3},
     "tags": ["SmokeTag"], "children": [
        {"class": "Part", "name": "Floor", "properties": {
            "Anchored": True, "Material": "Wood", "Size": v3(20, 1, 20), "Position": v3(0, 5, 0),
            "Color": {"t": "Color3", "v": [1, 0.5, 0]}}},
        {"class": "Part", "name": "Twin"}, {"class": "Part", "name": "Twin"},
        {"class": "Part", "name": "v1.2"},
        {"class": "ObjectValue", "name": "Ref", "properties": {"Value": {"t": "Instance", "v": "Workspace.Smoke.Floor"}}},
     ]},
    {"op": "create", "parent": "ServerScriptService", "class": "Script", "name": "SmokeScript",
     "properties": {"Source": "print('smoke-run')\nlocal a = 1\n", "Disabled": True}},
])
check("edit creates a batch", out["ok"] and out.get("applied") == 2, out)

out = use("inspect", "Workspace.Smoke.Floor")
p = out.get("properties", {})
check("inspect reads typed values", out["ok"] and p.get("Size") == v3(20, 1, 20) and p.get("Anchored") is True
      and p.get("Material") == {"t": "EnumItem", "v": "Material.Wood"}, out)
out = use("inspect", "Workspace.Smoke")
check("attributes and tags", out["ok"] and out["attributes"] == {"Level": 3} and out["tags"] == ["SmokeTag"], out)
out = use("inspect", "Workspace.Smoke.Ref", properties=["Value"])
check("instance reference", out["ok"] and out["properties"]["Value"] == {"t": "Instance", "v": "Workspace.Smoke.Floor"}, out)

out = use("tree", "Workspace.Smoke")
paths = [i["path"] for i in out.get("items", [])]
check("duplicate names get an index", "Workspace.Smoke.Twin[2]" in paths, paths)
check("dotted names stay a list", ["Workspace", "Smoke", "v1.2"] in paths, paths)
out = use("inspect", "Workspace.Smoke.Twin")
check("ambiguous path is refused", not out["ok"] and "2" in out["error"], out)
out = use("inspect", "Workspace.Smoke.Flor")
check("wrong name lists the children", not out["ok"] and "Floor" in out["error"], out)
out = use("tree", class_name="BasePart", name_contains="FLO", depth=10)
check("search", out["ok"] and [i["name"] for i in out["items"]] == ["Floor"], out)
out = use("tree", depth=10, limit=3)
check("limit marks truncated", out["ok"] and len(out["items"]) == 3 and out["truncated"] is True, out)

out = use("edit", operations=[
    {"op": "set", "path": "Workspace.Smoke.Floor", "properties": {"Transparency": 0.5}, "attributes": {"X": 1}},
    {"op": "delete", "path": "Workspace.Smoke.Ref"},
    {"op": "set", "path": "Workspace.Smoke.Floor", "properties": {"Size": "huge"}},
])
check("failed batch names the operation", not out["ok"], out)
out = use("inspect", "Workspace.Smoke.Floor")
left = use("tree", "Workspace.Smoke")
check("failed batch changes nothing", out["properties"].get("Transparency") == 0 and not out["attributes"]
      and "Ref" in [i["name"] for i in left["items"]], (out, left))

out = use("edit", label="Smoke ops", operations=[
    {"op": "clone", "path": "Workspace.Smoke.Floor", "parent": "Workspace", "name": "FloorCopy"},
    {"op": "move", "path": "Workspace.Smoke.Ref", "parent": "ServerStorage"},
    {"op": "delete", "path": "Workspace.Smoke.Twin[2]"},
])
check("clone, move, delete", out["ok"], out)
undo()
check("one undo reverts the whole batch", not use("inspect", "Workspace.FloorCopy")["ok"]
      and use("inspect", "Workspace.Smoke.Ref")["ok"] and use("inspect", "Workspace.Smoke.Twin[2]")["ok"])
check("services are protected", not use("edit", operations=[{"op": "delete", "path": "Workspace"}])["ok"])

out = use("script_edit", "ServerScriptService.SmokeScript", edits=[{"old": "a = 1", "new": "a = 2"}])
check("script edit", out["ok"] and "a = 2" in use("script_read", "ServerScriptService.SmokeScript")["source"], out)
use("script_edit", "ServerScriptService.SmokeScript", restore=1)
out = use("script_read", "ServerScriptService.SmokeScript")
check("script restore", "a = 1" in out.get("source", ""), out)
out = use("edit", operations=[{"op": "set", "path": "ServerScriptService.SmokeScript", "properties": {"Source": "x"}}])
check("edit refuses script code", not out["ok"] and "script_edit" in out["error"], out)

out = use("run", "print('hi', 1) warn('careful') return 1 + 1, workspace.Smoke.Floor, Vector3.new(1,2,3)")
check("run returns values", out["ok"] and out["returned"][0] == 2 and out["returned"][2] == v3(1, 2, 3)
      and out["returned"][1] == {"t": "Instance", "v": "Workspace.Smoke.Floor"}, out)
check("run captures output", [o["level"] for o in out.get("output", [])] == ["output", "warning"], out)
out = use("run", "local x = 1\nerror('boom')")
check("run reports errors with the line", not out["ok"] and "boom" in out["error"] and "2" in out["error"], out)
check("run reports syntax errors", not use("run", "local = 3")["ok"])
start = time.monotonic()
out = use("run", "task.wait(30)", timeout=2)
check("run times out", not out["ok"] and time.monotonic() - start < 6, out)
out = use("run", "return 0/0, math.huge, {}, {a=1}, nil, 'é'")
check("odd values survive JSON", out["ok"], out)
use("run", "return setmetatable({1, [5]=2}, {__tostring = function() error('no') end})")
check("a value that cannot be shown does not block the next change", use("run", "return 1")["ok"])
out = use("run", "return '\\255\\254'")
check("invalid text does not break the link", use("tree", depth=1)["ok"], out)

time.sleep(0.5)
out = use("console", level="warning")
check("console", out["ok"] and any("careful" in e["text"] for e in out["entries"]), out)
seen = out.get("last_seq", 0)
use("run", "print('after-mark')")
time.sleep(0.5)
out = use("console", after=seen)
check("console after", out["ok"] and any("after-mark" in e["text"] for e in out["entries"])
      and all(e["seq"] > seen for e in out["entries"]), out)

out = json.loads(API.tools["roblox_studio_select"](["Workspace.Smoke.Floor"], session=SESSION))
back = json.loads(API.tools["roblox_studio_select"](session=SESSION))
check("selection", out["ok"] and [i["path"] for i in back["items"]] == ["Workspace.Smoke.Floor"], back)

ops = [{"op": "create", "parent": "Workspace", "class": "Folder", "name": "Many", "children": [
    {"class": "Part", "name": f"P{i}", "properties": {"Anchored": True, "Position": v3(i, 50, 0)}} for i in range(1000)]}]
start = time.monotonic()
out = use("edit", operations=ops)
check("1000 parts in one call", out["ok"], out)
print(f"     1000 parts: {time.monotonic() - start:.2f} s")
start = time.monotonic()
for _ in range(50):
    use("tree", depth=1)
print(f"     50 reads: {(time.monotonic() - start) * 20:.1f} ms each")

out = use("run", "--!strict\nlocal x = 1\nreturn x -- last")
check("comments around the code", out["ok"] and out["returned"] == [1], out)



def sync(node: dict[str, Any], project: str = "smoke", name: str = "SmokeTS") -> dict[str, Any]:
    roots = [{"path": ["ReplicatedStorage", name], "node": node}]
    try:
        return {"ok": True, **studio_tools.hub().call("sync", {"project": project, "roots": roots}, session=SESSION)}
    except studio_tools.HubError as exc:
        return {"ok": False, "error": str(exc)}


def module(source: str, **kids: Any) -> dict[str, Any]:
    return {"c": "ModuleScript", "s": source, **({"k": kids} if kids else {})}


out = sync({"c": "Folder", "k": {"a": module("return 1", b=module("return 2")), "c": module("return 3")}})
check("sync creates", out.get("created") == 4, out)
out = sync({"c": "Folder", "k": {"a": module("return 1", b=module("return 9")), "c": {"c": "Script", "s": "-- x"}}})
check("sync changes only the difference", (out.get("created"), out.get("updated"), out.get("removed"), out.get("unchanged")) == (1, 1, 1, 1), out)
out = use("run", "local r = game.ReplicatedStorage.SmokeTS return r.a.b.Source, r.c.ClassName, #r:GetDescendants()")
check("sync result in the place", out.get("returned") == ["return 9", "Script", 3], out)
out = sync({"c": "Folder"}, project="another")
check("sync refuses another project's root", not out["ok"] and "smoke" in out["error"], out)
use("run", "local f = Instance.new('Folder') f.Name = 'ByHand' Instance.new('Part', f) f.Parent = game.ReplicatedStorage")
out = sync({"c": "Folder"}, name="ByHand")
kept = use("run", "return #game.ReplicatedStorage.ByHand:GetChildren()")
check("sync never replaces work made by hand", not out["ok"] and kept.get("returned") == [1], (out, kept))
use("edit", label="Smoke clean", operations=[{"op": "delete", "path": f"ReplicatedStorage.{n}"} for n in ("SmokeTS", "ByHand")])

found = json.loads(API.tools["roblox_sound_search"]("click", limit=3, session=SESSION))
check("sound search", found["ok"] and 0 < len(found["items"]) <= 3
      and all(i["artist"] in ("Roblox", "Pro Sound Effects") and i["seconds"] > 0 for i in found["items"]), found)

use("edit", label="Smoke boot", operations=[{"op": "create", "parent": "ServerScriptService", "class": "Script", "name": "SmokeBoot",
                                             "properties": {"Source": "print('boot line')\nerror('boot error')"}}])
out = use("playtest", "start")
check("playtest starts", out["ok"], out)
if not out["ok"]:
    sys.exit("no playtest: stopping here")
for side in ("server", "client"):
    def there(name: str, *args: Any, **kw: Any) -> dict[str, Any]:
        return json.loads(API.tools[f"roblox_studio_{name}"](*args, context=side, **kw))

    out = there("run", "print('from', 'play') return game:GetService('RunService'):IsServer(), nil, workspace.Smoke.Floor")
    check(f"{side}: run", out["ok"] and out["returned"][0] is (side == "server") and len(out["returned"]) == 3
          and out["output"] == [{"level": "output", "text": "from play"}], out)
    out = there("run", "local x = 1\nerror('boom')")
    check(f"{side}: error line", not out["ok"] and ":2:" in out["error"] and "boom" in out["error"], out)
    out = there("run", "local x = 1\nlocal = 2")
    check(f"{side}: syntax error line", not out["ok"] and ":2:" in out["error"], out)
    check(f"{side}: tree", there("tree", "Workspace", depth=1)["ok"])
    check(f"{side}: console", any("from play" in e["text"] for e in there("console", limit=500)["entries"]))
lines = [(e["level"], e["text"]) for e in json.loads(API.tools["roblox_studio_console"](limit=500, context="server"))["entries"]]
check("console has what scripts wrote at startup", lines.count(("output", "boot line")) == 1
      and any(level == "error" and "boot error" in text for level, text in lines), lines)
out = use("playtest", "start")
check("second start is refused", not out["ok"], out)
out = json.loads(API.tools["roblox_studio_playtest"]("stop"))
check("playtest stops", out["ok"], out)
check("edit still works after it", use("tree", depth=1)["ok"])

use("edit", label="Smoke clean", operations=[{"op": "delete", "path": p} for p in
    ("Workspace.Many", "Workspace.Smoke", "ServerScriptService.SmokeScript", "ServerScriptService.SmokeBoot")])
studio_tools.stop_hub()
print(f"\n{len(FAILED)} failed" if FAILED else "\nall passed")
sys.exit(bool(FAILED))
