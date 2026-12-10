---
description: "Ducky Studio link, the roblox_studio_* tools: install, paths, value format, batched edits with one undo step, script edits, running code, console, playtest contexts"
metadata:
  label: "Ducky Studio link"
---

# Ducky Studio link (`roblox_studio_*`)

## Order of work

1. `roblox_studio_status` → `ready`, or do what `hint` says.
2. `roblox_studio_tree` (`path`, `depth`; or search with `class_name` / `name_contains`).
3. `roblox_studio_inspect` on what you will change.
4. `roblox_studio_edit` with all operations of one idea in **one** call: it is one undo step for
   the person, and if one operation fails nothing changes.
5. Read back with `tree` / `inspect`, and `roblox_studio_console` with `level="error"`.

"This part", "what I selected" → `roblox_studio_select` with no arguments.

## Paths

`Workspace.Map.Part` · second of several same-named siblings: `Part[2]` · a name with a dot:
`["Workspace","v1.2"]`. Use the paths the tools return.

## Values

Numbers, text and booleans are plain. Enum: `"Wood"`. Others are tagged:

`{"t":"Vector3","v":[4,1,2]}` · `{"t":"Color3","v":[1,0.5,0]}` (0-1, not 0-255) ·
`{"t":"UDim2","v":[0.5,0,0,40]}` (scale, offset, scale, offset) · `{"t":"CFrame","v":[12 numbers]}` ·
`{"t":"Instance","v":"Workspace.Door"}` · also Vector2, UDim, BrickColor, NumberRange.

## Example

```json
{"label":"Add a lobby floor","operations":[
 {"op":"create","parent":"Workspace","class":"Model","name":"Lobby","children":[
  {"class":"Part","name":"Floor","properties":{"Anchored":true,"Material":"Wood",
   "Size":{"t":"Vector3","v":[60,1,60]},"Position":{"t":"Vector3","v":[0,0.5,0]}}}]}]}
```

Anchor static parts. Put `Source` in `properties` to create a script with its code.

## Scripts

`roblox_studio_script_read`, then `roblox_studio_script_edit` with `edits: [{old, new}]`; each `old`
must appear exactly once. If the person typed in between, the edit is refused: read again.

Studio's Ctrl+Z does **not** undo script code, and pressing it undoes the change before. To go back:
`roblox_studio_script_edit` with `restore=1` (the last 50 versions made here are kept). Tell the person.

## Running code

`roblox_studio_run` takes Luau. Prefer the other tools; use it for loops, terrain, raycasts and
measurements. `return` what you need to know.

## Playtest

`roblox_studio_playtest("start")` waits until the game runs. Then pass `context="server"` or
`context="client"` to tree, inspect, run and console: read `console` with `level="error"` on both
sides. Changes made there disappear at `roblox_studio_playtest("stop")`. Always stop what you started.
Keyboard, mouse and screenshots are still the official MCP's (`roblox_call`).
