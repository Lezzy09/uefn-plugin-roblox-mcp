# ROBLOX MCP

Our own Roblox Studio link, the official
[Roblox Studio MCP](https://create.roblox.com/docs/studio/mcp) and Open Cloud for [UEFN-Ducky](https://github.com/UEFN-Ducky/UEFN-Ducky)
(`roblox-mcp`). Install or update from the Store — do not install from a zip
by hand.

## User flow

1. Install / enable **ROBLOX MCP**.
2. Ask an agent to install the **Ducky Studio plugin** (`roblox_studio_setup`).
3. Restart Roblox Studio and open a place. Nothing to turn on in Studio.

How it works, the protocol and the security rules: [docs/studio-link.md](docs/studio-link.md).

Optional, for Roblox's own tools: Assistant → ⋯ → Manage MCP Servers → **Enable Studio as MCP
server**. The plugin owns stdio to `%LOCALAPPDATA%\Roblox\mcp.bat` (macOS: `StudioMCP`).
It writes no Cursor `mcp.json` row. Uninstalling the plugin removes the tools.

Optional: Settings → Roblox → Open Cloud API key (publish, assets, DataStores).

## Agent tools

| Tool | Purpose |
|------|---------|
| `roblox_studio_status` / `_setup` | Our link: state, install, uninstall |
| `roblox_studio_tree` / `_inspect` / `_select` | Read the place and the selection |
| `roblox_studio_edit` | Batched build / change, one undo step |
| `roblox_studio_script_read` / `_script_edit` | Scripts |
| `roblox_studio_run` / `_console` | Run code (in the plugin, or inside the playing game with `in_game`), read the output |
| `roblox_studio_playtest` | Start / stop a playtest, with one player or a real multiplayer test (`players=2..8`); server and every client are then reachable too |
| `roblox_studio_capture` | Picture of the 3D view, or a timed sheet of frames while an action plays (Windows) |
| `roblox_ts_create` / `_build` | A game in TypeScript: create from our template, compile, send to Studio (needs Node.js) |
| `roblox_sound_search` | Sounds from Roblox's library that a game may use |
| `roblox_animation_publish` | Publish an animation from the open place and get its id (needs the Open Cloud key) |
| `roblox_ts_publish_animations` | Publish every attack animation of a TypeScript game (R6 and R15) and write the ids into it |
| `roblox_ts_publish_textures` | Publish a TypeScript game's effect textures as images and write the ids into it (works in every published game) |
| `roblox_status` | Official MCP ready-state |
| `roblox_list_tools` | Live Studio tools + schemas |
| `roblox_call` | One Studio tool (`studio_id` injected when unique) |
| `roblox_redeploy` | Recreate stdio session |
| `roblox_cloud_*` | Open Cloud (key required) |
| `roblox_bridge_*` | AppData hop to/from UEFN |

## Tests

```bash
py -m pytest backend -q
```

## Studio plugin

TypeScript ([roblox-ts](https://roblox-ts.com)) in `scripts/studio`. After a change, rebuild and
commit `assets/DuckyStudio.rbxmx`:

```bash
cd scripts/studio && npm ci && npm run build
```

## Publish

```bash
py -3 scripts/release.py --publish --changelog "v1.0.0: ROBLOX MCP Studio + Open Cloud"
```

Requires `DUCKYOS_API_KEY`. Do not publish a dirty clone.

## License

MIT. Copyright (c) 2026 Mindful Path Company, LLC. See [LICENSE](LICENSE).
