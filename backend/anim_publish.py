"""Publish a TypeScript game's attack animations in one go (roblox_ts_publish_animations).

The game keeps its motion as code clips (client/abilities/poses.ts, ``<NAME>_CLIP``) and the published ids in
shared/animations.ts. This exports every clip named there for an R6 and an R15 rig inside Studio, so Roblox
receives files Studio wrote itself, then the caller publishes them and writes the ids back.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ANIMATIONS_FILE = Path("src") / "shared" / "animations.ts"
EXPORT_FOLDER = "DuckyAnimationExports"
FRESH_COPY = "DuckyAnimationExportModules"
RIGS = ("R6", "R15")

_ENTRY = re.compile(r'^(\s*)(\w+): \{ r6: "([^"]*)", r15: "([^"]*)" \},?\s*$', re.M)


class AnimationsFileError(ValueError):
    pass


def animation_names(source: str) -> list[str]:
    names = [m.group(2) for m in _ENTRY.finditer(source)]
    if not names:
        raise AnimationsFileError(
            'shared/animations.ts lists no animations; each line looks like: thunder: { r6: "", r15: "" },'
        )
    return names


def set_ids(source: str, ids: dict[str, dict[str, str]]) -> str:
    """Writes ``rbxassetid://`` ids into shared/animations.ts, keeping the ids of rigs not given."""

    def replace(match: re.Match[str]) -> str:
        indent, name, r6, r15 = match.groups()
        given = ids.get(name, {})
        r6 = f"rbxassetid://{given['R6']}" if given.get("R6") else r6
        r15 = f"rbxassetid://{given['R15']}" if given.get("R15") else r15
        return f'{indent}{name}: {{ r6: "{r6}", r15: "{r15}" }},'

    return _ENTRY.sub(replace, source)


def clip_constant(name: str) -> str:
    """``thunder`` -> ``THUNDER_CLIP``, ``fireDragon`` -> ``FIRE_DRAGON_CLIP``."""
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).upper() + "_CLIP"


def export_code(names: list[str]) -> str:
    """Luau for Studio (edit): build one KeyframeSequence per clip and rig; returns the owner and the paths."""
    clips = {name: clip_constant(name) for name in names}
    return f"""
local HttpService = game:GetService("HttpService")
local clips = HttpService:JSONDecode({json.dumps(json.dumps(clips))})
local scripts = game:GetService("StarterPlayer"):FindFirstChild("StarterPlayerScripts")
local ts = scripts and scripts:FindFirstChild("TS")
if ts == nil or ts:FindFirstChild("anim") == nil or ts.anim:FindFirstChild("export") == nil then
	error("compile and send the game first (roblox_ts_build): StarterPlayerScripts.TS.anim.export is missing")
end
-- A plugin keeps every module it required: copy them so a rebuilt game exports its new clips, not the old ones.
local leftover = scripts:FindFirstChild("{FRESH_COPY}")
if leftover then leftover:Destroy() end
local fresh = ts:Clone()
fresh.Name = "{FRESH_COPY}"
fresh.Parent = scripts
local old = game.ReplicatedStorage:FindFirstChild("{EXPORT_FOLDER}")
if old then old:Destroy() end
local folder = Instance.new("Folder")
folder.Name = "{EXPORT_FOLDER}"
folder.Parent = game.ReplicatedStorage
local made = {{}}
local ok, problem = pcall(function()
	local export = require(fresh.anim.export)
	local poses = require(fresh.abilities.poses)
	for name, constant in clips do
		local clip = poses[constant]
		if clip == nil then error("client/abilities/poses.ts has no " .. constant .. " for the animation " .. name, 0) end
		for _, rigType in {{ Enum.HumanoidRigType.R6, Enum.HumanoidRigType.R15 }} do
			local rig = game:GetService("Players"):CreateHumanoidModelFromDescription(Instance.new("HumanoidDescription"), rigType)
			local sequence = export.toKeyframeSequence(clip, rig)
			sequence.Name = name .. "_" .. rigType.Name
			sequence.Parent = folder
			rig:Destroy()
			table.insert(made, {{ name = name, rig = rigType.Name }})
		end
	end
end)
fresh:Destroy()
if not ok then error(problem, 0) end
return HttpService:JSONEncode({{
	creatorType = game.CreatorType.Name,
	creatorId = tostring(game.CreatorId),
	made = made,
}})
"""


CLEANUP_CODE = f"""
local folder = game.ReplicatedStorage:FindFirstChild("{EXPORT_FOLDER}")
if folder then folder:Destroy() end
return true
"""


def sequence_path(name: str, rig: str) -> list[str]:
    return ["ReplicatedStorage", EXPORT_FOLDER, f"{name}_{rig}"]
