import { Players, Workspace } from "@rbxts/services";

/**
 * Freezes the local player's movement while it casts or is stunned. It turns off the movement controls and
 * auto-rotation instead of touching WalkSpeed, which the game uses for upgrades.
 */

interface Controls {
	Enable(enabled?: boolean): void;
	Disable(): void;
}

export type LockReason = "cast" | "stun" | "guard";

let controls: Controls | undefined;
const locks = new Map<LockReason, number>();
let releaseThread: thread | undefined;

function getControls(): Controls | undefined {
	if (controls !== undefined) {
		return controls;
	}
	const module = Players.LocalPlayer.FindFirstChild("PlayerScripts")?.FindFirstChild("PlayerModule");
	if (module === undefined || !module.IsA("ModuleScript")) {
		return undefined;
	}
	const [ok, playerModule] = pcall(() => require(module) as { GetControls(this: unknown): Controls });
	if (ok && playerModule !== undefined) {
		controls = playerModule.GetControls();
	}
	return controls;
}

function humanoid(): Humanoid | undefined {
	return Players.LocalPlayer.Character?.FindFirstChildOfClass("Humanoid");
}

function lockedUntil(): number {
	let latest = 0;
	locks.forEach((untilTime) => {
		latest = math.max(latest, untilTime);
	});
	return latest;
}

/** Re-applies the state the remaining locks ask for, and schedules the next release. */
function refresh(): void {
	if (releaseThread !== undefined) {
		task.cancel(releaseThread);
		releaseThread = undefined;
	}
	const remaining = lockedUntil() - Workspace.GetServerTimeNow();
	const h = humanoid();
	if (remaining <= 0) {
		locks.clear();
		getControls()?.Enable();
		if (h !== undefined) {
			h.AutoRotate = true;
		}
		return;
	}
	getControls()?.Disable();
	if (h !== undefined) {
		h.AutoRotate = false;
		h.Move(Vector3.zero);
		h.Jump = false;
	}
	releaseThread = task.delay(remaining, () => {
		releaseThread = undefined;
		refresh();
	});
}

export function isLocked(reason?: LockReason): boolean {
	const untilTime = reason !== undefined ? locks.get(reason) ?? 0 : lockedUntil();
	return Workspace.GetServerTimeNow() < untilTime;
}

/** Locks movement until `untilServerTime` (Workspace.GetServerTimeNow() scale); a later lock extends it. */
export function lockUntil(reason: LockReason, untilServerTime: number): void {
	if (untilServerTime <= (locks.get(reason) ?? 0)) {
		return;
	}
	locks.set(reason, untilServerTime);
	refresh();
}

/** Ends one kind of lock now (cast refused or interrupted), or every lock (respawn). */
export function unlock(reason?: LockReason): void {
	if (reason === undefined) {
		locks.clear();
	} else {
		locks.delete(reason);
	}
	refresh();
}

/** Turns the local character to face a point on the ground, at once. */
export function face(target: Vector3): void {
	const root = Players.LocalPlayer.Character?.FindFirstChild("HumanoidRootPart");
	if (root === undefined || !root.IsA("BasePart")) {
		return;
	}
	const flat = new Vector3(target.X, root.Position.Y, target.Z);
	if (flat.sub(root.Position).Magnitude > 0.5) {
		root.CFrame = CFrame.lookAt(root.Position, flat);
	}
}

Players.LocalPlayer.CharacterAdded.Connect(() => unlock());
