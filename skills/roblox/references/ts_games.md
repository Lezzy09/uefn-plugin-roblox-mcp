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
| Add an attack or spell | `shared/abilities.ts` (id, cooldown, range), then `client/abilities/<id>.ts` with `play(caster, origin, aim)`, wired in `client/abilities/main.ts` |
| Animate a character (attack pose, emote) | `client/abilities/poses.ts`: a `Clip`, played with `playAttackAnimation`; publish it with `roblox_animation_publish` (see Effects) |
| Make an effect | Only from `client/vfx` (see below) |

## Effects (VFX)

`client/vfx` is the only way to draw effects. Every client draws them, after the server sends `abilityUsed`;
the server only checks the cooldown, the range and that the player is alive.

- Timing: `timeline([[0, charge], [0.5, hit]])`. Anticipation, a short pause, a violent hit, a long fade.
- Particles: `burst(kind, at)` (fire, sparks, embers, smoke, flash, dust, electric), `aura(kind, part)`.
- Lines: `bolt(from, to)`, `arcs(part, seconds)`.
- Shapes: `dome`, `shockwave`, `fireRing`, `groundSpikes`, `orb` (a moving glowing ball, for projectiles).
- Ground: `crater`, `debris`, `groundBelow`.
- Drawn textures: `sprite(name, at)` (faces the camera, plays a flipbook), `groundSprite`, `strip(name, from, to)`.
  Names come from `vfx/textures.ts`: images baked into the code, no upload. They show on ImageLabel and Decal only,
  never on ParticleEmitter, Beam or Trail (those keep `rbxasset://` textures).
- Character animation, best quality: a published Animation played by the Animator (it replicates, blends
  and can be edited in Studio's Animation Editor). Write the motion as a `Clip` in `client/abilities/poses.ts`
  (`{ at, pose, ease }` keys, `pitch`/`yaw`/`roll` in degrees per joint, `root.pos` to lift the body, `r6` to
  replace joints on R6, `markers` for the hit instants). Then:
  1. In Studio, build the rigs' sequences: `require(game.StarterPlayer.StarterPlayerScripts.TS.anim.export)`
     `.toKeyframeSequence(clip, rig)` for an R6 and an R15 rig (`Players:CreateHumanoidModelFromDescription`),
     parented under ReplicatedStorage.
  2. `roblox_animation_publish` on each one (Open Cloud key with asset read+write). The game owner must own
     it: publish to the group when the game belongs to a group.
  3. Put the ids in `shared/animations.ts`. `playAttackAnimation(character, name, clip)` plays them; with no
     id it animates the clip in code, so the game works before anything is published.
  Feet stay flat on the ground and R6 folds missing elbows and knees by itself. Check on R6 and R15 dummies.
- Screen: `shake`, `fovPunch`, `screenTint`, `speedLines`, `lightPulse`. They do nothing when motion is reduced.
- Colours: a palette from light to dark, `["#FFF6D0", "#FF9A1F", "#D63A12"]`. The hit point is white-hot,
  the rim is the darkest colour.
- Budget: `BUDGET` caps parts, emitters and beams. Over it, the oldest effect that frees the missing kind stops.
- Check in Studio on a dark scene, frame by frame. A look you have not seen is not done.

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
