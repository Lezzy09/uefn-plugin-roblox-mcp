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
| Add an attack or spell | `shared/abilities.ts` (id, cooldown, lock, hits), then `client/abilities/<id>.ts` with `play(caster, origin, aim, startAt)` returning a `CastHandle`, wired in `client/abilities/casts.ts` (see Combat) |
| Change damage, knockback, stun | the `hits` of the attack in `shared/abilities.ts` |
| Change blocking (damage through, break) | `shared/guard.ts`; which hits break it: `guardBreak` in `shared/abilities.ts` |
| Change the punch combo (steps, timing) | `jab1`..`jab4`, `COMBO`, `COMBO_WINDOW` in `shared/abilities.ts`; poses in `client/abilities/comboPoses.ts` (see Combat) |
| Animate a character (attack pose, emote) | `client/abilities/poses.ts`: a `Clip`, played with `playAttackAnimation`; publish them all with `roblox_ts_publish_animations` (see Effects) |
| Make an effect | Only from `client/vfx` (see below) |

## Combat

The attacker's own client starts the attack at once (no wait for the server), the others join in sync:
- `casts.castLocal` checks the lock, turns the body to the aim (`facesAim`), locks movement for `lock` seconds,
  plays it, then sends `useAbility(id, aim, castId, startedAt)`; `startedAt` is `Workspace.GetServerTimeNow()`.
- The server (`server/abilities.ts`) trusts `startedAt` only within the last 0.3 s, checks cooldown, lock, stun and
  range, then sends `abilityUsed` to everyone. The others play it from `serverNow - startedAt`, so all screens
  show the same instant. A refused cast sends `abilityCancelled(..., "refused")`: the attacker stops it and gets
  the cooldown back. A stunned attacker is `"interrupted"`.
- Hits are only decided by the server (`server/combat.ts`), at `startedAt + hit.at`: damage with falloff,
  knockback, stun, knock-down, hit-stop. Each victim's own client moves its character (it owns its physics);
  the server moves the training dummies. Every client draws the impact (`client/combat/hits.ts`).
- Movement locks (`client/combat/lock.ts`) disable the controls and auto-rotate, never `WalkSpeed`, and are named
  by reason ("cast", "stun") so one never frees the other.
- Training dummies (`server/dummies.ts`, `TRAINING` in `shared/config.ts`) stand in front of the spawn: test every
  hit there. Set `dummies` to 0 for a real game.
  Then test player against player: `roblox_studio_playtest("start", players=2)` (see studio_link.md, Several players).
- The basic attack is a punch combo (left click, R2, the big fist button on touch): `jab1`..`jab4` in
  `shared/abilities.ts`, chained with `follows` (the server refuses a step without the one before it, within
  `COMBO_WINDOW`) and a `rest` after the finisher. `client/abilities/combo.ts` picks the step and keeps a press made
  during a punch so fast clicking never drops one. Punch hits use `center: "front"`: a sphere `FRONT_REACH` ahead,
  everyone pushed the way the attacker faces. Clips are in `comboPoses.ts`; to add a step, add the ability, its
  clip, its line in `shared/animations.ts`, and extend `COMBO`.
- Guard: hold F (L2, the shield button on touch). `shared/guard.ts` holds the numbers (chip damage, how wide the
  front is, break stun and cooldown). The server tags a guarding character "Guarding" (every client shows the
  pose from the tag) and decides in `server/combat.ts`: a blow from the front is `guarded("blocked")` instead of
  `hit`; a hit with `guardBreak: true` breaks it (`guarded("broken")`, then the hit with a longer stun). The guard
  turns with the camera, so a player aims it. Attacking is refused while guarding, guarding while attacking or
  stunned. The last training dummy (`TRAINING.guardingDummies`) always guards: hit it from the front and behind.

## Effects (VFX)

`client/vfx` is the only way to draw effects. Every client draws them: the attacker at once, the others after the
server sends `abilityUsed`.

- Timing: `timeline([[0, charge], [0.5, hit]])`. Anticipation, a short pause, a violent hit, a long fade.
- Particles: `burst(kind, at)` (fire, sparks, embers, smoke, flash, dust, electric), `aura(kind, part)`.
- Lines: `bolt(from, to)`, `arcs(part, seconds)`.
- Shapes: `dome`, `shockwave`, `fireRing`, `groundSpikes`, `orb` (a moving glowing ball, for projectiles).
- Ground: `crater`, `debris`, `groundBelow`.
- Drawn textures: `sprite(name, at)` (faces the camera, plays a flipbook), `groundSprite`, `strip(name, from, to)`.
  Names come from `vfx/textures.ts`: images baked into the code, no upload. They show on ImageLabel and Decal only,
  never on ParticleEmitter, Beam or Trail (those keep `rbxasset://` textures).
  Baked images use EditableImage: a published game shows them only with "Allow Mesh / Image APIs" on (Experience
  Settings > Security, needs an ID-verified 13+ owner). Better: `roblox_ts_publish_textures(project)` publishes
  the same pictures (`textures/*.png`) as images on the user's account and writes their ids in
  `vfx/textureIds.ts`; then they work everywhere and use no decoding memory. A refused id falls back by itself.
- Ground marks: `scorch("bolt" | "fire", at, radius)` after a big impact, with `crater` and `debris`.
- Character animation, best quality: a published Animation played by the Animator (it replicates, blends
  and can be edited in Studio's Animation Editor). Write the motion as a `Clip` in `client/abilities/poses.ts`
  (`{ at, pose, ease }` keys, `pitch`/`yaw`/`roll` in degrees per joint, `root.pos` to lift the body, `r6` to
  replace joints on R6, `markers` for the hit instants). Then:
  1. Add the animation to `shared/animations.ts` (`name: { r6: "", r15: "" },`) with a `<NAME>_CLIP` in poses.ts.
  2. `roblox_ts_build`, then `roblox_ts_publish_animations(project)` (Open Cloud key with asset read+write):
     Studio exports every clip for R6 and R15, they are published, and their ids are written into
     `shared/animations.ts`. They go to the group that owns the game, else to the key's account: Roblox plays an
     animation only in games of its owner. Each person publishes their own; never copy someone else's ids.
  3. `roblox_ts_build` again. `playAttackAnimation(character, name, clip)` plays them; with no id, or an id
     Roblox refuses (another owner), it animates the clip in code, so the game always works.
  For one KeyframeSequence already in the place, `roblox_animation_publish(path, name)`.
  Feet stay flat on the ground and R6 folds missing elbows and knees by itself. Check on R6 and R15 dummies.
- Screen: `shake`, `fovPunch`, `screenTint`, `speedLines`, `lightPulse`. They do nothing when motion is reduced.
  Give them the effect's position (`screenSource(caster, at)`): full on the attacker's screen, fading with
  distance on the others, so a fight across the map does not flash everyone.
- Colours: a palette from light to dark, `["#FFF6D0", "#FF9A1F", "#D63A12"]`. The hit point is white-hot,
  the rim is the darkest colour.
- Budget: `BUDGET` caps parts, emitters and beams. Over it, the oldest effect that frees the missing kind stops.
- Detail: counts go through `motionCount(count, at)`: fewer pieces far from the camera, on phones and on low
  graphics, none past 650 studs. A new effect passes its position too.
- Check in Studio on a dark scene, frame by frame: `roblox_studio_capture(frames=12, seconds=3, code=...)` during a
  playtest (see studio_link, Seeing the game). A look you have not seen is not done.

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
- `next`, `end`, `local` and other Luau keywords are refused as variable names; pick another word.
- An interface member written `stop(): void` must be assigned with method syntax (`stop() {}`). To assign arrow
  functions, declare it `readonly stop: () => void`.
- No `any`. Use `unknown` and `typeIs`.
- Scripts are `name.server.ts` and `name.client.tsx`. Everything else is a module. No file named `init`.
- A new package must be an `@rbxts/` one: `npm install --ignore-scripts @rbxts/<name>`.
- Saving needs a published place. In an unpublished one the game runs and forgets.
