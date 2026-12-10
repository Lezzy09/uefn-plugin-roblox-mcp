# Ducky Studio link

Our own connection to Roblox Studio: a Studio plugin written in TypeScript (roblox-ts) and a
local hub inside ROBLOX MCP. Agents get `roblox_studio_*` tools. The official Studio MCP
(`roblox_call`) stays as it is and is the fallback.

## Why

- Nothing to turn on in Studio: no Assistant toggle, no "Allow HTTP Requests".
- Our own tools: batched edits with one undo step, and later audits, scripted playtests with a
  verdict, and asset approval.
- Game code in TypeScript. Places that already contain Luau keep working; the link reads and
  edits any place.

Not goals: copying another product's code, a virtual machine, replacing Studio or publishing.

## Checked in Studio (2026-12-10, HttpEnabled = false, no prompt shown)

A local plugin could send HTTP to 127.0.0.1, open a WebSocket with a custom header through
`HttpService:CreateWebStreamClient`, send 5 bytes and 300 000 bytes, and use `loadstring`.

## Approaches

| Approach | Trade-off |
|---|---|
| Tools on top of the official MCP only | Least work, but needs the Assistant toggle and is limited to Roblox's tools |
| HTTP long polling plugin | Works, slower, one request per answer |
| **WebSocket plugin + hub in the Ducky plugin** (chosen) | Instant both ways; we maintain a Studio plugin |

## Parts

```
agent -> roblox_studio_* tool -> hub (127.0.0.1:47810) <- WebSocket - Ducky Studio plugin
```

- `scripts/studio/` - TypeScript source of the Studio plugin. Not shipped (the build skips `scripts/`).
- `assets/DuckyStudio.rbxmx` - the built plugin, shipped. Holds placeholders, never a token.
- `backend/studio_hub.py` - the hub. Ducky loads this plugin in several processes (window, tool
  server, agent hosts). The first one to bind the port is the hub; the others send their calls
  through it, and one of them takes over when it exits.
- `backend/studio_install.py` - writes the plugin, with this PC's port and token, into Studio's
  Plugins folder. Only when the person (or their agent) asks. Uninstall removes that one file.

## Security

The link can run code in an open place, so:

- The hub binds 127.0.0.1 only.
- Every connection needs `Authorization: Bearer <token>`: 32 random bytes, made on this PC, kept in
  AppData and in the installed plugin file. Never logged, never in a tool result, never in git.
- A connection that carries an `Origin` header (a web page) is refused.

## Protocol 1

UTF-8 JSON text messages. Studio connects to `ws://127.0.0.1:<port>/studio`.

First message, from the plugin:

```json
{"type":"hello","protocol":1,"plugin_version":"0.1.0","session":"<guid>","context":"edit",
 "place_name":"Place1","place_id":0,"game_id":0}
```

`context` is `edit`, `server` or `client`: during a playtest Studio runs plugins in each data
model, and each one connects as its own session. The hub answers `{"type":"welcome","protocol":1}`
or closes the connection.

Request from the hub: `{"type":"request","id":"7","method":"tree","params":{}}`

Reply: `{"type":"response","id":"7","ok":true,"result":{}}` or
`{"type":"response","id":"7","ok":false,"error":"readable message"}`

Requests run concurrently in the plugin; a slow one never blocks another. The plugin reconnects
by itself: after 1 s, then doubling up to 10 s.

### Paths

An instance path is a JSON array of names from the DataModel's children down:
`["Workspace","Map","Part"]`. `[]` is the DataModel. The tools also accept `Workspace.Map.Part` and
the hub side splits it. When several siblings share a name the plugin refuses with an error that
gives the count; a name segment may be `{"name":"Part","index":2}` (1-based, in GetChildren order).
Every returned instance has `path` in this form, with an index only where it is needed.

### Values

Booleans, numbers and strings are plain JSON. Everything else is `{"t":"<type>","v":...}`:

| t | v |
|---|---|
| Vector3 / Vector2 | `[x,y,z]` / `[x,y]` |
| CFrame | 12 numbers, GetComponents order |
| Color3 | `[r,g,b]`, 0-1 |
| UDim / UDim2 | `[scale,offset]` / `[xs,xo,ys,yo]` |
| BrickColor | name |
| EnumItem | `"Material.Wood"` |
| NumberRange | `[min,max]` |
| Instance | path |
| nil | null |
| anything else (read only) | tostring text |

When writing, a plain string is accepted for an enum property (`"Wood"`).

### Methods

| method | params | result |
|---|---|---|
| `ping` | - | `{context, place_name, place_id, game_id, plugin_version}` |
| `tree` | `path`=[], `depth`=2 (max 10), `class_name`?, `name_contains`?, `limit`=200 (max 1000) | `{items:[{path,name,class,children}], truncated}`; `children` is the child count |
| `inspect` | `path`, `properties`? (names) | `{path,name,class,properties,attributes,tags,children}`; `children` is the child count |
| `selection` | `paths`? (sets it when present) | `{items:[{path,name,class}]}` |
| `script_read` | `path` | `{path,class,source,lines}` |
| `script_write` | `path`, `source`, `expected_source`? | `{path,lines}`; refuses when `expected_source` differs from the live source |
| `edit` | `label`, `operations` | `{applied, results}` |
| `run` | `code`, `timeout`=30 | `{returned:[values], output:[{level,text}], seconds}` |
| `console` | `after`=0, `limit`=100 (max 500), `level`? | `{entries:[{seq,level,text,time}], last_seq}`; level is output, info, warning or error |
| `play_start` (edit) | - | `{starting:true}`; the playtest's server and client then connect as sessions |
| `play_stop` (server) | - | `{stopping:true}`; those sessions then close |

`loadstring` is off in a playtest, so `run` requires a temporary ModuleScript there.

`edit` operations, applied in order:

- `{"op":"create","parent":path,"class":"Part","name":"Floor","properties":{},"attributes":{},"tags":[],"children":[same shape without op/parent]}`
- `{"op":"set","path":path,"properties":{},"attributes":{},"tags_add":[],"tags_remove":[]}`
- `{"op":"move","path":path,"parent":path}`
- `{"op":"clone","path":path,"parent":path,"name":"Copy"}`
- `{"op":"delete","path":path}`

In the edit context one `edit` is one undo step (ChangeHistoryService recording). If any operation
fails the recording is cancelled, so nothing is changed, and the error names the operation's index.
Studio never records a script's `Source` (checked 2026-12-10, every way of writing it), so Ctrl+Z
cannot undo `script_write`, and `edit` refuses `Source` on an existing script. Ducky keeps the last 50
versions of each script it changes, in AppData, and can restore them. `edit` and
`script_write` refuse services and the DataModel as targets for delete, move and clone.

## Next steps

1. This link. 2. TypeScript game projects (create, compile, sync to the open place).
3. Audits. 4. Playtests with a verdict. 5. Asset creation and approval.
