import { Players, UserInputService, Workspace } from "@rbxts/services";
import { AbilityId, findAbility } from "shared/abilities";
import { getStoreState } from "../store";
import { castLocal } from "./casts";
import { getInputType } from "../ui/hooks/useInputType";
import { isGuarding } from "../combat/guard";

const SEND_DEBOUNCE = 0.25;
const AIM_RAY_DISTANCE = 260;

const cooldownEnds = new Map<AbilityId, number>();
const lastSentAt = new Map<AbilityId, number>();
const listeners = new Set<() => void>();

function emit(): void {
	listeners.forEach((listener) => listener());
}

export function notifyAbilityUsed(id: AbilityId): void {
	const ability = findAbility(id);
	if (ability === undefined) {
		return;
	}
	cooldownEnds.set(id, os.clock() + ability.cooldown);
	if (ability.rest !== undefined) {
		cooldownEnds.set(ability.rest.id, math.max(getCooldownEnd(ability.rest.id), os.clock() + ability.rest.seconds));
	}
	emit();
}

/** The server refused the cast: the button is ready again. */
export function clearCooldown(id: AbilityId): void {
	cooldownEnds.delete(id);
	lastSentAt.delete(id);
	emit();
}

export function getCooldownEnd(id: AbilityId): number {
	return cooldownEnds.get(id) ?? 0;
}

export function isOnCooldown(id: AbilityId): boolean {
	return os.clock() < getCooldownEnd(id);
}

export function subscribeCooldowns(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function buildAimFilter(): Array<Instance> {
	const excluded: Array<Instance> = [];
	for (const player of Players.GetPlayers()) {
		if (player.Character !== undefined) {
			excluded.push(player.Character);
		}
	}
	const vfxFolder = Workspace.FindFirstChild("VFX");
	if (vfxFolder !== undefined) {
		excluded.push(vfxFolder);
	}
	return excluded;
}

function computeAim(root: BasePart, range: number): Vector3 {
	if (range <= 0) {
		return root.Position;
	}

	const camera = Workspace.CurrentCamera;
	if (camera !== undefined) {
		const rayOrigin =
			getInputType() === "mouse"
				? UserInputService.GetMouseLocation()
				: camera.ViewportSize.mul(0.5);
		const unitRay = camera.ViewportPointToRay(rayOrigin.X, rayOrigin.Y);

		const params = new RaycastParams();
		params.FilterType = Enum.RaycastFilterType.Exclude;
		params.FilterDescendantsInstances = buildAimFilter();

		const hit = Workspace.Raycast(unitRay.Origin, unitRay.Direction.mul(AIM_RAY_DISTANCE), params);
		if (hit !== undefined) {
			return hit.Position;
		}

		const flatLook = new Vector3(camera.CFrame.LookVector.X, 0, camera.CFrame.LookVector.Z);
		if (flatLook.Magnitude > 0.05) {
			return root.Position.add(flatLook.Unit.mul(range * 0.75));
		}
	}

	const flatRoot = new Vector3(root.CFrame.LookVector.X, 0, root.CFrame.LookVector.Z);
	const dir = flatRoot.Magnitude > 0.05 ? flatRoot.Unit : new Vector3(0, 0, -1);
	return root.Position.add(dir.mul(range * 0.75));
}

/** Starts the attack if it can start now; true when it did. */
export function triggerAbility(id: AbilityId): boolean {
	const store = getStoreState();
	if (!store.loaded || store.openScreen !== undefined) {
		return false;
	}

	const ability = findAbility(id);
	if (ability === undefined || isGuarding()) {
		return false;
	}

	const now = os.clock();
	if (now < getCooldownEnd(id)) {
		return false;
	}
	const prevSent = lastSentAt.get(id);
	if (prevSent !== undefined && now - prevSent < SEND_DEBOUNCE) {
		return false;
	}

	const character = Players.LocalPlayer.Character;
	if (character === undefined) {
		return false;
	}
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0) {
		return false;
	}
	const root = character.FindFirstChild("HumanoidRootPart");
	if (root === undefined || !root.IsA("BasePart")) {
		return false;
	}

	lastSentAt.set(id, now);
	// Plays at once; the server confirms or cancels it.
	if (castLocal(id, computeAim(root, ability.range))) {
		notifyAbilityUsed(id);
		return true;
	}
	return false;
}
