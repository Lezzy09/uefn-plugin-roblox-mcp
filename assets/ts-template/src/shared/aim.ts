import { Players, Workspace } from "@rbxts/services";

/**
 * Where an attack lands, computed the same way by the caster's client (to play it at once) and by the
 * server (the result that counts), so the prediction lands on the same spot.
 */

const RAY_UP = 24;
const RAY_DOWN = 220;
const MAX_HEIGHT_GAP = 40;

function nonCharacterFilter(extra: ReadonlyArray<Instance>): RaycastParams {
	const exclude: Array<Instance> = [...extra];
	for (const player of Players.GetPlayers()) {
		if (player.Character !== undefined) {
			exclude.push(player.Character);
		}
	}
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.FilterDescendantsInstances = exclude;
	return params;
}

/** Clamps a requested aim to the ability range, then drops it onto the ground. */
export function landingPoint(
	origin: Vector3,
	requested: Vector3,
	range: number,
	exclude: ReadonlyArray<Instance> = [],
): Vector3 {
	let target = origin;
	if (range > 0) {
		const flat = new Vector3(requested.X - origin.X, 0, requested.Z - origin.Z);
		const y = math.clamp(requested.Y, origin.Y - MAX_HEIGHT_GAP, origin.Y + MAX_HEIGHT_GAP);
		target =
			flat.Magnitude > range
				? new Vector3(origin.X + flat.Unit.X * range, y, origin.Z + flat.Unit.Z * range)
				: new Vector3(requested.X, y, requested.Z);
	}
	const hit = Workspace.Raycast(
		target.add(new Vector3(0, RAY_UP, 0)),
		new Vector3(0, -RAY_DOWN, 0),
		nonCharacterFilter(exclude),
	);
	return hit !== undefined ? hit.Position : new Vector3(target.X, origin.Y - 3, target.Z);
}
