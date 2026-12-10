---
description: "Roblox games in TypeScript (roblox-ts): create from the Ducky template, edit, build into Studio, playtest; UI kit, sounds, feel, saving, remotes, and the traps of roblox-ts"
metadata:
  label: "TypeScript games"
---

# TypeScript games

Use this for a new game, or when the project folder has `roblox-ts` in `package.json`. For a place that
already has Luau scripts made by hand, keep working in Luau.

## Loop

1. `roblox_ts_create(name)` makes the folder and installs the packages. It is a small finished game: coins,
   upgrades, settings. Change its rules, keep its kit.
2. Edit `src/` with your file tools. Never edit `out/`, `include/`, or the synced scripts in Studio: the next
   build replaces them.
3. `roblox_ts_build(project)`. Errors come with file and line, and then nothing was sent.
4. `roblox_studio_playtest("start")`, then `roblox_studio_console(context="server", level="error")` and the
   same with `context="client"`. An empty error list in both is part of done.
5. Look at it: a screenshot through `roblox_call`, at a phone size too when you changed the interface.
6. `roblox_studio_playtest("stop")`.

Build the map with `roblox_studio_edit`, not in code. Give parts a CollectionService tag and let code find the
tag (`CoinSpawn` marks where coins appear).

## Where things go

| You want to | Edit |
|---|---|
| Change prices, speeds, amounts | `shared/config.ts` |
| Save something new | `shared/state.ts`, add it to `PlayerState` and `DEFAULT_STATE` |
| Change or translate words | `shared/text.ts`. No visible text anywhere else |
| Add a message between client and server | `shared/net.ts`: the type, and its name in `serverNet.start` |
| Change game rules | `server/` |
| Restyle everything | `client/ui/theme.ts` |
| Add a window | `client/ui/screens/`, from `Window`, `Button` and the other components |
| Add a sound | `roblox_sound_search`, then one row in `client/fx/sfx.ts` |

## Rules

- The server decides. The client asks and shows. Server handlers get `unknown` arguments: check type, NaN, range,
  and the rate limit, every time.
- No yield between checking a price and taking the coins.
- Every action answers at once: press state, sound, then the result. An action that fails says why.
- Every screen works with touch, mouse and gamepad. Touch targets are 44 pixels or more.
- Movement and shake respect the player's setting and `ReducedMotionEnabled`.
- One sound per action. The same sound for the same meaning everywhere.
- Animate with bindings, not with React state every frame.

## Traps of roblox-ts

- `{ ...state, field: undefined }` removes the field, but `{ ...state, ...patch }` cannot: a key holding
  `undefined` does not exist in Luau, so the old value stays.
- `.size()` instead of `.length`; arrays cannot hold `undefined`.
- `0` and `""` are falsy as in JavaScript; compare explicitly.
- `a.add(b)`, `a.sub(b)`, `a.mul(b)` for Vector3, UDim2 and CFrame. Operators do not work.
- `next` and `end`-like Luau names are refused as variable names; pick another word.
- No `any`. Use `unknown` and `typeIs`.
- Scripts are `name.server.ts` and `name.client.tsx`. Everything else is a module. No file named `init`.
- A new package must be an `@rbxts/` one: `npm install --ignore-scripts @rbxts/<name>`.
- Saving needs a published place. In an unpublished one the game runs and forgets.
