import { Players, Workspace } from "@rbxts/services";
import { AbilityId } from "shared/abilities";
import { clientNet } from "shared/net";
import { knockDown } from "shared/ragdoll";
import { freezeCaster } from "../abilities/casts";
import { freezeClip } from "../anim/player";
import { playSfxAt } from "../fx/sfx";
import { burst, Palette, shake, sprite } from "../vfx";
import { lockUntil } from "./lock";

/**
 * A hit landed. Everyone sees the impact and the hit-stop; the victim's own client, which owns its
 * character's physics, does the push, the stun and the fall.
 */

const IMPACT: Palette = ["#FFFFFF", "#FFE9A8", "#FF9A3C"];

function rootOf(character: Model): BasePart | undefined {
	const root = character.FindFirstChild("HumanoidRootPart");
	return root !== undefined && root.IsA("BasePart") ? root : undefined;
}

function onHit(
	victim: Model,
	attacker: Player,
	_id: AbilityId,
	knock: Vector3,
	stun: number,
	ragdoll: boolean,
	hitStop: number,
	_damage: number,
): void {
	const root = rootOf(victim);
	if (root === undefined) {
		return;
	}
	const me = Players.LocalPlayer;
	const at = root.Position;

	// The blow: a white-hot pop on the body, both fighters hold for a few frames.
	sprite("impact", at, { size: 7, grow: 1.5, life: 0.16, rotation: math.random() * 360 });
	burst("flash", at, { count: 3, scale: 1.2, palette: IMPACT });
	burst("sparks", at, { count: 10, scale: 1, palette: IMPACT, direction: knock.Magnitude > 0 ? knock.Unit : undefined });
	playSfxAt("thunderHit", at, { pitch: 1.5, volume: 0.6 });
	freezeCaster(attacker, hitStop);
	freezeClip(victim, hitStop);
	if (attacker === me || victim === me.Character) {
		shake(0.35, 0.18, at);
	}

	if (victim !== me.Character) {
		return;
	}
	const stunEnd = Workspace.GetServerTimeNow() + hitStop + stun;
	lockUntil("stun", stunEnd);
	task.delay(hitStop, () => {
		if (root.Parent === undefined) {
			return;
		}
		root.AssemblyLinearVelocity = knock;
		if (ragdoll) {
			knockDown(victim, stun);
		}
	});
}

let started = false;

export function startHits(): void {
	if (started) {
		return;
	}
	started = true;
	clientNet.on("hit", onHit);
}
