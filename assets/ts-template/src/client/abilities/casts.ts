import { Players, Workspace } from "@rbxts/services";
import { AbilityId, findAbility } from "shared/abilities";
import { landingPoint } from "shared/aim";
import { clientNet } from "shared/net";
import { face, isLocked, lockUntil, unlock } from "../combat/lock";
import * as dragon from "./dragon";
import * as jab from "./jab";
import * as thunder from "./thunder";
import { CastHandle } from "./types";

/**
 * Casts on this client. The local player's attack plays the instant the key is pressed (prediction) and the
 * server confirms or cancels it; other players' attacks start at the server time they began, so every
 * screen shows the same frame.
 */

interface Playing {
	readonly id: AbilityId;
	readonly caster: Player;
	readonly handle: CastHandle;
}

const playing = new Map<string, Playing>();
let nextCastId = 1;

const keyOf = (caster: Player, castId: number) => `${caster.UserId}:${castId}`;

function start(caster: Player, id: AbilityId, origin: CFrame, aim: Vector3, startAt: number): CastHandle {
	if (id === "thunder") {
		return thunder.play(caster, origin, aim, startAt);
	}
	if (id === "dragon") {
		return dragon.play(caster, origin, aim, startAt);
	}
	return jab.play(caster, id, origin, startAt);
}

function track(caster: Player, castId: number, id: AbilityId, handle: CastHandle, duration: number): void {
	const key = keyOf(caster, castId);
	playing.set(key, { id, caster, handle });
	task.delay(duration + 0.5, () => {
		if (playing.get(key)?.handle === handle) {
			playing.delete(key);
		}
	});
}

/** The local player's cast: plays now, then asks the server. Returns false when it cannot start. */
export function castLocal(id: AbilityId, requestedAim: Vector3): boolean {
	const ability = findAbility(id);
	const player = Players.LocalPlayer;
	const root = player.Character?.FindFirstChild("HumanoidRootPart");
	if (ability === undefined || root === undefined || !root.IsA("BasePart") || isLocked()) {
		return false;
	}
	const vfx = Workspace.FindFirstChild("VFX");
	const aim = landingPoint(root.Position, requestedAim, ability.range, vfx !== undefined ? [vfx] : []);
	let origin = root.CFrame;
	if (ability.facesAim) {
		face(aim);
		const flat = new Vector3(aim.X, root.Position.Y, aim.Z);
		if (flat.sub(root.Position).Magnitude > 0.5) {
			origin = CFrame.lookAt(root.Position, flat);
		}
	}
	const startedAt = Workspace.GetServerTimeNow();
	lockUntil("cast", startedAt + ability.lock);

	const castId = nextCastId;
	nextCastId += 1;
	track(player, castId, id, start(player, id, origin, aim, 0), ability.duration);
	clientNet.send("useAbility", id, aim, castId, startedAt);
	return true;
}

/** A cast the server accepted. The caster's own is already playing. */
export function onAbilityUsed(caster: Player, id: AbilityId, origin: CFrame, aim: Vector3, startedAt: number, castId: number): void {
	if (playing.has(keyOf(caster, castId))) {
		return;
	}
	const ability = findAbility(id);
	const late = Workspace.GetServerTimeNow() - startedAt;
	if (ability === undefined || late > ability.duration) {
		return;
	}
	track(caster, castId, id, start(caster, id, origin, aim, math.max(0, late)), ability.duration);
}

/** Refused or interrupted: stop it here too. Returns the ability when it was the local player's. */
export function onAbilityCancelled(caster: Player, castId: number): AbilityId | undefined {
	const key = keyOf(caster, castId);
	const cast = playing.get(key);
	if (cast === undefined) {
		return undefined;
	}
	playing.delete(key);
	cast.handle.cancel();
	if (caster === Players.LocalPlayer) {
		unlock("cast");
		return cast.id;
	}
	return undefined;
}

/** Hit-stop on everything this caster is casting. */
export function freezeCaster(caster: Player, seconds: number): void {
	playing.forEach((cast) => {
		if (cast.caster === caster) {
			cast.handle.freeze(seconds);
		}
	});
}
