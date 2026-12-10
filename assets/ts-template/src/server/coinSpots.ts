import { CollectionService, Players, Workspace } from "@rbxts/services";
import { COINS } from "shared/config";

const MIN_COIN_SPACING = 4;
const MAX_ATTEMPTS = 24;
const RAY_START_HEIGHT = 120;
const RAY_MAX_DISTANCE = 240;

const rng = new Random();
const spawnParts: Array<BasePart> = [];

function getBaseRaycastFilter(ignoreFolder: Instance): Array<Instance> {
	const filter: Array<Instance> = [ignoreFolder];
	for (const player of Players.GetPlayers()) {
		if (player.Character !== undefined) filter.push(player.Character);
	}
	return filter;
}

function raycastGround(origin: Vector3, maxDistance: number, baseFilter: Array<Instance>): Vector3 | undefined {
	const filter = table.clone(baseFilter);
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.IgnoreWater = false;

	let currentOrigin = origin;
	let remaining = maxDistance;
	for (let step = 0; step < 6 && remaining > 0; step++) {
		params.FilterDescendantsInstances = filter;
		const result = Workspace.Raycast(currentOrigin, new Vector3(0, -remaining, 0), params);
		if (result === undefined || result.Material === Enum.Material.Water) return undefined;
		if (result.Instance.IsA("BasePart") && !result.Instance.CanCollide) {
			filter.push(result.Instance);
			remaining -= currentOrigin.Y - result.Position.Y;
			currentOrigin = result.Position;
			continue;
		}
		return result.Position;
	}
	return undefined;
}

function hasEnoughSpacing(candidate: Vector3, occupied: ReadonlyArray<Vector3>): boolean {
	for (const position of occupied) {
		if (candidate.sub(position).Magnitude < MIN_COIN_SPACING) return false;
	}
	return true;
}

function getFallbackCenter(): Vector3 {
	const spawn =
		Workspace.FindFirstChildOfClass("SpawnLocation") ??
		Workspace.GetDescendants().find((inst): inst is SpawnLocation => inst.IsA("SpawnLocation"));
	return spawn !== undefined ? spawn.Position : Vector3.zero;
}

function pickFromTagged(
	spawns: Array<BasePart>,
	filter: Array<Instance>,
	occupied: ReadonlyArray<Vector3>,
	hoverHeight: number,
): Vector3 | undefined {
	const count = spawns.size();
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const part = spawns[rng.NextInteger(0, count - 1)];
		const halfX = math.max(0, part.Size.X * 0.5 - 1);
		const halfZ = math.max(0, part.Size.Z * 0.5 - 1);
		const offsetX = halfX > 0 ? rng.NextNumber(-halfX, halfX) : 0;
		const offsetZ = halfZ > 0 ? rng.NextNumber(-halfZ, halfZ) : 0;
		const topY = part.Size.Y * 0.5;

		const origin = part.CFrame.PointToWorldSpace(new Vector3(offsetX, topY + 4, offsetZ));
		const ground = raycastGround(origin, 40, filter);
		const candidate =
			ground !== undefined
				? ground.add(new Vector3(0, hoverHeight, 0))
				: part.CFrame.PointToWorldSpace(new Vector3(offsetX, topY + hoverHeight, offsetZ));

		if (hasEnoughSpacing(candidate, occupied)) return candidate;
	}
	return undefined;
}

function pickAroundSpawn(filter: Array<Instance>, occupied: ReadonlyArray<Vector3>, hoverHeight: number): Vector3 | undefined {
	const center = getFallbackCenter();
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const angle = rng.NextNumber(0, math.pi * 2);
		const dist = COINS.radius * math.sqrt(rng.NextNumber());
		const origin = new Vector3(center.X + math.cos(angle) * dist, center.Y + RAY_START_HEIGHT, center.Z + math.sin(angle) * dist);
		const ground = raycastGround(origin, RAY_MAX_DISTANCE, filter);
		if (ground === undefined) continue;
		const candidate = ground.add(new Vector3(0, hoverHeight, 0));
		if (hasEnoughSpacing(candidate, occupied)) return candidate;
	}
	return undefined;
}

function addSpawnPart(instance: Instance): boolean {
	if (!instance.IsA("BasePart") || spawnParts.indexOf(instance) >= 0) return false;
	spawnParts.push(instance);
	return true;
}

export function findSpot(occupied: ReadonlyArray<Vector3>, ignoreFolder: Instance, hoverHeight: number): Vector3 | undefined {
	const filter = getBaseRaycastFilter(ignoreFolder);
	const validSpawns = spawnParts.filter((part) => part.IsDescendantOf(Workspace));
	if (validSpawns.size() > 0) return pickFromTagged(validSpawns, filter, occupied, hoverHeight);
	return pickAroundSpawn(filter, occupied, hoverHeight);
}

/** Collects existing tagged spawn parts first, then listens for parts added or removed later. */
export function start(onSpawnPartAdded: () => void): void {
	for (const instance of CollectionService.GetTagged(COINS.spawnTag)) {
		addSpawnPart(instance);
	}
	CollectionService.GetInstanceAddedSignal(COINS.spawnTag).Connect((instance) => {
		if (addSpawnPart(instance)) onSpawnPartAdded();
	});
	CollectionService.GetInstanceRemovedSignal(COINS.spawnTag).Connect((instance) => {
		if (!instance.IsA("BasePart")) return;
		const index = spawnParts.indexOf(instance);
		if (index >= 0) spawnParts.unorderedRemove(index);
	});
}
