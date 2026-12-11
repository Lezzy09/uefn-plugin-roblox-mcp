import { Players, Workspace } from "@rbxts/services";
import { AbilityHit, AbilityId } from "shared/abilities";
import { GUARD } from "shared/guard";
import { serverNet } from "shared/net";
import { knockDown } from "shared/ragdoll";
import { breakGuard, guardFaces, isGuarding } from "./guard";

/**
 * Hits: who is inside an attack when it lands, damage, push, stun. Players' characters are pushed by their
 * own client (Roblox gives each player the physics of its character); characters without a player
 * (dummies, NPCs) are pushed here.
 */

const stunnedUntil = new Map<Model, number>();
const interruptListeners = new Array<(victim: Player) => void>();

export function isStunned(character: Model): boolean {
	const untilTime = stunnedUntil.get(character);
	return untilTime !== undefined && Workspace.GetServerTimeNow() < untilTime;
}

/** Called when a player is stunned, so its own cast in progress can be cut. */
export function onPlayerStunned(listener: (victim: Player) => void): void {
	interruptListeners.push(listener);
}

function characterOf(part: BasePart): Model | undefined {
	let node: Instance | undefined = part.Parent;
	while (node !== undefined && node !== Workspace) {
		if (node.IsA("Model") && node.FindFirstChildOfClass("Humanoid") !== undefined) {
			return node;
		}
		node = node.Parent;
	}
	return undefined;
}

function livingRoot(character: Model): BasePart | undefined {
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0) {
		return undefined;
	}
	const root = character.FindFirstChild("HumanoidRootPart");
	return root !== undefined && root.IsA("BasePart") ? root : undefined;
}

/** Everyone with a Humanoid inside the sphere, except the caster. */
function victimsAround(center: Vector3, radius: number, caster: Model | undefined): Array<[Model, BasePart]> {
	const found = new Set<Model>();
	const victims: Array<[Model, BasePart]> = [];
	for (const part of Workspace.GetPartBoundsInRadius(center, radius + 3)) {
		const character = characterOf(part);
		if (character === undefined || character === caster || found.has(character)) {
			continue;
		}
		found.add(character);
		const root = livingRoot(character);
		if (root === undefined || root.Position.sub(center).Magnitude > radius + 1.5) {
			continue;
		}
		if (character.FindFirstChildOfClass("ForceField") !== undefined) {
			continue;
		}
		victims.push([character, root]);
	}
	return victims;
}

/** Same beat as a player victim: the push starts when the hit-stop ends. */
function pushNonPlayer(character: Model, root: BasePart, knock: Vector3, hit: AbilityHit): void {
	task.delay(hit.hitStop, () => {
		if (root.Parent === undefined) {
			return;
		}
		if (!root.Anchored) {
			root.AssemblyLinearVelocity = knock;
		}
		if (hit.ragdoll) {
			knockDown(character, hit.stun);
		}
	});
}

/** Hits everyone in the sphere. `push` sets one direction for all (a punch), else they fly away from the centre. */
export function resolveHit(caster: Player, id: AbilityId, hit: AbilityHit, center: Vector3, push?: Vector3): void {
	const casterCharacter = caster.Character;
	const facing = casterCharacter?.GetPivot().LookVector ?? new Vector3(0, 0, -1);
	const casterPosition = casterCharacter?.GetPivot().Position ?? center;
	const now = Workspace.GetServerTimeNow();

	for (const [character, root] of victimsAround(center, hit.radius, casterCharacter)) {
		const offset = root.Position.sub(center);
		const flat = new Vector3(offset.X, 0, offset.Z);
		const away = push ?? (flat.Magnitude > 0.2 ? flat.Unit : new Vector3(facing.X, 0, facing.Z).Unit);
		const falloff = push !== undefined ? 1 : math.clamp(1 - offset.Magnitude / hit.radius, 0.35, 1);
		const knock = away.mul(hit.knockback * falloff).add(new Vector3(0, hit.lift * falloff, 0));
		const victimPlayer = Players.GetPlayerFromCharacter(character);

		// A guard facing the blow (from the blast's centre, or the attacker when the centre is on the victim).
		let stun = hit.stun;
		if (isGuarding(character) && guardFaces(root, flat.Magnitude > 1 ? center : casterPosition)) {
			if (hit.guardBreak !== true) {
				const nudge = away.mul(GUARD.blockedPush);
				character.FindFirstChildOfClass("Humanoid")?.TakeDamage(hit.damage * GUARD.chip);
				if (victimPlayer === undefined) {
					pushNonPlayer(character, root, nudge, { ...hit, ragdoll: false, stun: 0, hitStop: GUARD.blockedHitStop });
				}
				serverNet.sendAll("guarded", character, caster, id, "blocked", nudge);
				continue;
			}
			breakGuard(character);
			stun = math.max(stun, GUARD.breakStun);
			serverNet.sendAll("guarded", character, caster, id, "broken", knock);
		}

		character.FindFirstChildOfClass("Humanoid")?.TakeDamage(hit.damage);
		stunnedUntil.set(character, now + stun);
		task.delay(stun + 0.5, () => {
			const untilTime = stunnedUntil.get(character);
			if (untilTime !== undefined && Workspace.GetServerTimeNow() >= untilTime) {
				stunnedUntil.delete(character);
			}
		});

		if (victimPlayer === undefined) {
			pushNonPlayer(character, root, knock, { ...hit, stun });
		} else {
			for (const listener of interruptListeners) {
				listener(victimPlayer);
			}
		}
		serverNet.sendAll("hit", character, caster, id, knock, stun, hit.ragdoll, hit.hitStop, hit.damage);
	}
}

const MAX_PUSHED_PARTS = 24;
const MAX_PUSH_SPEED = 80;

/** Loose props (unanchored parts) fly away from the blast too. */
export function pushProps(center: Vector3, hit: AbilityHit): void {
	const pushed = new Set<BasePart>();
	for (const part of Workspace.GetPartBoundsInRadius(center, hit.radius + 6)) {
		if (pushed.size() >= MAX_PUSHED_PARTS) {
			break;
		}
		if (part.Anchored || characterOf(part) !== undefined) {
			continue;
		}
		const root = part.AssemblyRootPart ?? part;
		if (root.Anchored || pushed.has(root)) {
			continue;
		}
		pushed.add(root);
		const offset = root.Position.sub(center);
		const flat = new Vector3(offset.X, 0, offset.Z);
		const away = flat.Magnitude > 0.05 ? flat.Unit : new Vector3(1, 0, 0);
		const falloff = math.clamp(1 - offset.Magnitude / (hit.radius + 6), 0.25, 1);
		const velocity = root.AssemblyLinearVelocity.add(
			away.mul(hit.knockback * falloff).add(new Vector3(0, hit.lift * falloff, 0)),
		);
		root.AssemblyLinearVelocity = velocity.Magnitude > MAX_PUSH_SPEED ? velocity.Unit.mul(MAX_PUSH_SPEED) : velocity;
	}
}
