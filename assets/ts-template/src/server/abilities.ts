import { Players, Workspace } from "@rbxts/services";
import { AbilityId, COMBO_WINDOW, findAbility, FRONT_REACH, MAX_CAST_REWIND } from "shared/abilities";
import { landingPoint } from "shared/aim";
import { serverNet } from "shared/net";
import { isStunned, onPlayerStunned, pushProps, resolveHit } from "./combat";
import { setGuard } from "./guard";
import * as limits from "./limits";

/**
 * Checks each cast, then runs its hits on the same clock as the effects. The cast starts when the caster
 * pressed the key (clamped to MAX_CAST_REWIND ago), so the hit lands on the frame the caster saw.
 */

const MAX_COORD = 1e6;
const MAX_TIME = 1e12;
const MAX_CAST_ID = 2 ** 31;

interface ActiveCast {
	readonly castId: number;
	readonly threads: Array<thread>;
	readonly endsAt: number;
	cancelled: boolean;
}

const lastCast = new Map<Player, Map<AbilityId, number>>();
const lockedUntil = new Map<Player, number>();
/** Steps that must wait after a combo finisher. */
const restUntilOf = new Map<Player, Map<AbilityId, number>>();
/** Casts whose effects still run: a new cast may start once the caster is free, before the last one ends. */
const active = new Map<Player, Array<ActiveCast>>();
let started = false;

function finiteTime(value: unknown): value is number {
	return typeIs(value, "number") && value === value && math.abs(value) < MAX_TIME;
}

function finiteCoord(value: number): boolean {
	return value === value && math.abs(value) < MAX_COORD;
}

function finiteVector(vec: Vector3): boolean {
	return finiteCoord(vec.X) && finiteCoord(vec.Y) && finiteCoord(vec.Z);
}

function livingRoot(player: Player): BasePart | undefined {
	const character = player.Character;
	if (character === undefined || !character.IsDescendantOf(Workspace)) {
		return undefined;
	}
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0) {
		return undefined;
	}
	const root = character.FindFirstChild("HumanoidRootPart");
	return root !== undefined && root.IsA("BasePart") ? root : undefined;
}

/** Cuts the player's casts in progress: their remaining hits never land, and every client stops them. */
function interrupt(player: Player): void {
	const casts = active.get(player);
	active.delete(player);
	lockedUntil.delete(player);
	if (casts === undefined) {
		return;
	}
	const now = Workspace.GetServerTimeNow();
	for (const cast of casts) {
		cast.cancelled = true;
		for (const thread of cast.threads) {
			pcall(() => task.cancel(thread));
		}
		if (now < cast.endsAt) {
			serverNet.sendAll("abilityCancelled", player, cast.castId, "interrupted");
		}
	}
}

function forget(player: Player, cast: ActiveCast): void {
	const casts = active.get(player);
	if (casts === undefined) {
		return;
	}
	const index = casts.indexOf(cast);
	if (index >= 0) {
		casts.remove(index);
	}
	if (casts.size() === 0) {
		active.delete(player);
	}
}

function reject(player: Player, castId: number): void {
	serverNet.send(player, "abilityCancelled", player, castId, "refused");
}

/** Guard up only when free to act: alive, not stunned, not in the middle of an attack. */
function handleSetGuard(player: Player, on: unknown): void {
	if (!limits.allow(player, "setGuard") || !typeIs(on, "boolean")) {
		return;
	}
	const character = player.Character;
	if (character === undefined) {
		return;
	}
	if (on && (livingRoot(player) === undefined || isStunned(character) || Workspace.GetServerTimeNow() < (lockedUntil.get(player) ?? 0) - 0.05)) {
		return;
	}
	setGuard(character, on);
}

function handleUseAbility(player: Player, rawId: unknown, rawAim: unknown, rawCastId: unknown, rawStart: unknown): void {
	if (!limits.allow(player, "useAbility")) {
		return;
	}
	if (!typeIs(rawCastId, "number") || rawCastId % 1 !== 0 || rawCastId < 1 || rawCastId > MAX_CAST_ID) {
		return;
	}
	const castId = rawCastId;
	if (!typeIs(rawId, "string") || !typeIs(rawAim, "Vector3") || !finiteVector(rawAim) || !finiteTime(rawStart)) {
		return reject(player, castId);
	}
	const ability = findAbility(rawId);
	const root = livingRoot(player);
	const character = player.Character;
	if (ability === undefined || root === undefined || character === undefined || isStunned(character)) {
		return reject(player, castId);
	}

	// The key press, in server time: no earlier than the caster's ping allows, never in the future.
	const now = Workspace.GetServerTimeNow();
	const startedAt = math.clamp(rawStart, now - MAX_CAST_REWIND, now);
	const cooldowns = lastCast.get(player) ?? new Map<AbilityId, number>();
	lastCast.set(player, cooldowns);
	const previous = cooldowns.get(ability.id);
	if (previous !== undefined && startedAt < previous + ability.cooldown - 0.05) {
		return reject(player, castId);
	}
	if (startedAt < (lockedUntil.get(player) ?? 0) - 0.05) {
		return reject(player, castId);
	}
	// A combo step needs the step before it, recently, and after this step's last use.
	if (ability.follows !== undefined) {
		const before = cooldowns.get(ability.follows);
		if (before === undefined || startedAt - before > COMBO_WINDOW + 0.1 || (previous !== undefined && previous > before)) {
			return reject(player, castId);
		}
	}
	const restUntil = restUntilOf.get(player)?.get(ability.id);
	if (restUntil !== undefined && startedAt < restUntil - 0.05) {
		return reject(player, castId);
	}
	// Attacking lowers the guard.
	setGuard(character, false);
	cooldowns.set(ability.id, startedAt);
	lockedUntil.set(player, startedAt + ability.lock);
	if (ability.rest !== undefined) {
		const rests = restUntilOf.get(player) ?? new Map<AbilityId, number>();
		rests.set(ability.rest.id, startedAt + ability.rest.seconds);
		restUntilOf.set(player, rests);
	}

	const aim = landingPoint(root.Position, rawAim, ability.range);
	let origin = root.CFrame;
	if (ability.facesAim) {
		const flat = new Vector3(aim.X, root.Position.Y, aim.Z);
		if (flat.sub(root.Position).Magnitude > 0.5) {
			origin = CFrame.lookAt(root.Position, flat);
		}
	}

	const cast: ActiveCast = { castId, threads: [], endsAt: startedAt + ability.duration, cancelled: false };
	const casts = active.get(player) ?? [];
	casts.push(cast);
	active.set(player, casts);
	serverNet.sendAll("abilityUsed", player, ability.id, origin, aim, startedAt, castId);

	for (const hit of ability.hits) {
		const delay = math.max(0, startedAt + hit.at - Workspace.GetServerTimeNow());
		cast.threads.push(
			task.delay(delay, () => {
				const casterRoot = livingRoot(player);
				if (casterRoot === undefined || cast.cancelled) {
					return;
				}
				if (hit.center === "front") {
					// Where the caster faces now: the fist goes where the body turned.
					const facing = casterRoot.CFrame.LookVector;
					const flat = new Vector3(facing.X, 0, facing.Z);
					const forward = flat.Magnitude > 0.05 ? flat.Unit : new Vector3(0, 0, -1);
					resolveHit(player, ability.id, hit, casterRoot.Position.add(forward.mul(FRONT_REACH)), forward);
					return;
				}
				const center = hit.center === "caster" ? landingPoint(casterRoot.Position, casterRoot.Position, 0) : aim;
				resolveHit(player, ability.id, hit, center);
				pushProps(center, hit);
			}),
		);
	}
	cast.threads.push(
		task.delay(math.max(0, cast.endsAt - Workspace.GetServerTimeNow()), () => forget(player, cast)),
	);
}

function watchDeaths(player: Player): void {
	player.CharacterAdded.Connect((character) => {
		character.WaitForChild("Humanoid", 10);
		character.FindFirstChildOfClass("Humanoid")?.Died.Connect(() => interrupt(player));
	});
}

export function start(): void {
	if (started) {
		return;
	}
	started = true;

	serverNet.on("useAbility", handleUseAbility);
	serverNet.on("setGuard", handleSetGuard);
	onPlayerStunned(interrupt);
	Players.PlayerAdded.Connect(watchDeaths);
	for (const player of Players.GetPlayers()) {
		watchDeaths(player);
	}
	Players.PlayerRemoving.Connect((player) => {
		interrupt(player);
		lastCast.delete(player);
		lockedUntil.delete(player);
		restUntilOf.delete(player);
	});
}
