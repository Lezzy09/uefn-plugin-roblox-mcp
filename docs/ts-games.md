# TypeScript games

Step 2 of [the Studio link](studio-link.md): a Roblox game written in TypeScript (roblox-ts), built
and sent to the open place by the agent.

## Tools

| Tool | What it does |
|---|---|
| `roblox_ts_create` | Copy `assets/ts-template` to a new folder (Documents/Roblox by default), install its packages |
| `roblox_ts_build` | Compile; errors come back with file and line. If it compiles, send it to Studio |
| `roblox_sound_search` | Find sounds in Roblox's library that the game may use |
| `roblox_animation_publish` | Publish an animation made in Studio as a Roblox Animation and get its id (Open Cloud key) |
| `roblox_ts_publish_animations` | Publish all the game's attack animations for R6 and R15 and write their ids into `shared/animations.ts` |
| `roblox_ts_publish_textures` | Publish the game's effect textures (`textures/*.png`) as images and write their ids into `src/client/vfx/textureIds.ts` |

Agents edit the `.ts` / `.tsx` files with their own file tools. Node.js is needed on the PC.

## The template is a small finished game

Collect coins, buy upgrades, change the settings. It exists to be changed: it shows one good way to do
each thing, and an agent replaces the rules and keeps the kit.

| Folder | Content |
|---|---|
| `src/shared` | `config` (tuning), `state` (what is saved), `text` (every word), `net` (typed remotes) |
| `src/server` | `data` (saving), `economy`, `coins`, `character`, `main.server` |
| `src/client/ui` | `theme`, components and screens, React |
| `src/client/fx` | `sfx` (sounds), `motion` (springs, shake, bursts) |

Rules: the server decides and checks every argument; the client shows. Every screen works with touch,
mouse and gamepad, on a phone and a television. Sounds come only from the catalogues of Roblox and Pro
Sound Effects, which any experience may use.

## Sending the build (`sync`)

The hub side reads `default.project.json` with Rojo's rules (`$path`, `init` files, nested project
files and their names) and sends each `$path` node as a root:

`sync` params: `{"project":"<name>","roots":[{"path":["ReplicatedStorage","TS"],"node":NODE}]}` with
`NODE = {"c":"ModuleScript","s":"<source>","k":{"<child name>":NODE}}` (`s` and `k` optional).
Result: `{created, updated, removed, unchanged}`.

The plugin changes only what differs. A root it made carries the attribute `DuckyProject`; inside it,
anything that is not in the build is removed. It refuses to take over an instance without that
attribute, so work made by hand is never replaced. Only in the edit context.
