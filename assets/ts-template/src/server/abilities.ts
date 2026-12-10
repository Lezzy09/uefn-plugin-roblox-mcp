import { Players, Workspace } from "@rbxts/services";
import { AbilityId, findAbility } from "shared/abilities";
import { serverNet } from "shared/net";
import * as limits from "./limits";

interface ImpactPush {
	readonly delay: number;
	readonly radius: number;
	readonly speed: number;
	readonly lift: number;
}

const IMPACT_PUSH: Record<AbilityId, ImpactPush> = {
	thunder: { delay: 0.85, radius: 26, speed: 56, lift: 28 },
	dragon: { delay: 1.75, radius: 32, speed: 68, lift: 34 },
};

const MAX_COORD = 1e6;
const RAY_UP_OFFSET = 24;
const RAY_DOWN_DISTANCE = 220;
const MAX_PUSHED_PARTS = 24;
const MAX_PUSH_SPEED = 80;

const cooldowns = new Map<Player, Map<AbilityId, number>>();
let started = false;

function isFiniteNumber(value: number): boolean {
	return value === value && math.abs(value) < MAX_COORD;
}

function isFiniteVector(vec: Vector3): boolean {
	return isFiniteNumber(vec.X) && isFiniteNumber(vec.Y) && isFiniteNumber(vec.Z);
}

function getLivingRoot(player: Player): BasePart | undefined {
	const character = player.Character;
	if (character === undefined || !character.IsDescendantOf(Workspace)) {
		return undefined;
	}
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0 || humanoid.GetState() === Enum.HumanoidStateType.Dead) {
		return undefined;
	}
	const root = character.FindFirstChild("HumanoidRootPart");
	if (root === undefined || !root.IsA("BasePart")) {
		return undefined;
	}
	return root;
}

function collectCharacterModels(): Array<Instance> {
	const excluded: Array<Instance> = [];
	for (const player of Players.GetPlayers()) {
		if (player.Character !== undefined) {
			excluded.push(player.Character);
		}
	}
	return excluded;
}

function projectToGround(target: Vector3, fallbackY: number): Vector3 {
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.FilterDescendantsInstances = collectCharacterModels();

	const rayStart = new Vector3(target.X, target.Y + RAY_UP_OFFSET, target.Z);
	const hit = Workspace.Raycast(rayStart, new Vector3(0, -RAY_DOWN_DISTANCE, 0), params);
	if (hit !== undefined) {
		return hit.Position;
	}
	return new Vector3(target.X, fallbackY, target.Z);
}

function belongsToCharacter(part: BasePart): boolean {
	const ancestor = part.FindFirstAncestorOfClass("Model");
	if (ancestor === undefined) {
		return false;
	}
	return ancestor.FindFirstChildOfClass("Humanoid") !== undefined;
}

function pushUnanchoredNear(hitPos: Vector3, spec: ImpactPush): void {
	const overlap = new OverlapParams();
	overlap.FilterType = Enum.RaycastFilterType.Exclude;
	overlap.FilterDescendantsInstances = collectCharacterModels();

	const nearby = Workspace.GetPartBoundsInRadius(hitPos, spec.radius, overlap);
	const pushedRoots = new Set<BasePart>();
	let pushedCount = 0;

	for (const part of nearby) {
		if (pushedCount >= MAX_PUSHED_PARTS) {
			break;
		}
		if (part.Anchored || belongsToCharacter(part)) {
			continue;
		}
		const assemblyRoot = part.AssemblyRootPart ?? part;
		if (assemblyRoot.Anchored || pushedRoots.has(assemblyRoot)) {
			continue;
		}
		pushedRoots.add(assemblyRoot);
		pushedCount += 1;

		const delta = assemblyRoot.Position.sub(hitPos);
		const dist = delta.Magnitude;
		const falloff = math.clamp(1 - dist / spec.radius, 0.25, 1);
		const flat = new Vector3(delta.X, 0, delta.Z);
		const horizDir = flat.Magnitude > 0.05 ? flat.Unit : new Vector3(1, 0, 0);

		const impulse = horizDir.mul(spec.speed * falloff).add(new Vector3(0, spec.lift * falloff, 0));
		const combined = assemblyRoot.AssemblyLinearVelocity.add(impulse);
		assemblyRoot.AssemblyLinearVelocity =
			combined.Magnitude > MAX_PUSH_SPEED ? combined.Unit.mul(MAX_PUSH_SPEED) : combined;
	}
}

function handleUseAbility(player: Player, rawId: unknown, rawAim: unknown): void {
	if (!limits.allow(player, "useAbility")) {
		return;
	}
	if (!typeIs(rawId, "string") || !typeIs(rawAim, "Vector3")) {
		return;
	}
	if (!isFiniteVector(rawAim)) {
		return;
	}

	const ability = findAbility(rawId);
	if (ability === undefined) {
		return;
	}

	const root = getLivingRoot(player);
	if (root === undefined) {
		return;
	}

	const now = os.clock();
	let playerCooldowns = cooldowns.get(player);
	if (playerCooldowns === undefined) {
		playerCooldowns = new Map<AbilityId, number>();
		cooldowns.set(player, playerCooldowns);
	}
	const readyAt = playerCooldowns.get(ability.id);
	if (readyAt !== undefined && now < readyAt) {
		return;
	}
	playerCooldowns.set(ability.id, now + ability.cooldown);

	const origin = root.CFrame;
	const originPos = origin.Position;

	// Clamp horizontal aim to range, keeping elevation near the caster so ground raycast stays sane.
	let clampedTarget = originPos;
	if (ability.range > 0) {
		const flatDelta = new Vector3(rawAim.X - originPos.X, 0, rawAim.Z - originPos.Z);
		const dist = flatDelta.Magnitude;
		if (dist > ability.range) {
			const dir = flatDelta.Unit;
			clampedTarget = new Vector3(
				originPos.X + dir.X * ability.range,
				math.clamp(rawAim.Y, originPos.Y - 40, originPos.Y + 40),
				originPos.Z + dir.Z * ability.range,
			);
		} else {
			clampedTarget = new Vector3(
				rawAim.X,
				math.clamp(rawAim.Y, originPos.Y - 40, originPos.Y + 40),
				rawAim.Z,
			);
		}
	}

	const aim = projectToGround(clampedTarget, originPos.Y - 3);
	serverNet.sendAll("abilityUsed", player, ability.id, origin, aim);

	const pushSpec = IMPACT_PUSH[ability.id];
	task.delay(pushSpec.delay, () => {
		pushUnanchoredNear(aim, pushSpec);
	});
}

export function start(): void {
	if (started) {
		return;
	}
	started = true;

	serverNet.on("useAbility", handleUseAbility);
	Players.PlayerRemoving.Connect((player) => {
		cooldowns.delete(player);
	});
}
