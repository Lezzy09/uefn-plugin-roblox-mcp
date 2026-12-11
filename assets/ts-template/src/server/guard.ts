import { CollectionService, Workspace } from "@rbxts/services";
import { GUARD } from "shared/guard";

/** Who holds a guard (players and dummies), and who just had it broken. */

const brokenUntil = new Map<Model, number>();

export function isGuarding(character: Model): boolean {
	return CollectionService.HasTag(character, GUARD.tag);
}

/** Raises or drops the guard. Raising is refused for a while after a break. */
export function setGuard(character: Model, on: boolean): boolean {
	if (on === isGuarding(character)) {
		return on;
	}
	if (!on) {
		CollectionService.RemoveTag(character, GUARD.tag);
		return false;
	}
	if (Workspace.GetServerTimeNow() < (brokenUntil.get(character) ?? 0)) {
		return false;
	}
	CollectionService.AddTag(character, GUARD.tag);
	return true;
}

export function breakGuard(character: Model): void {
	setGuard(character, false);
	const untilTime = Workspace.GetServerTimeNow() + GUARD.breakCooldown;
	brokenUntil.set(character, untilTime);
	task.delay(GUARD.breakCooldown + 0.1, () => {
		if (brokenUntil.get(character) === untilTime) {
			brokenUntil.delete(character);
		}
	});
}

/** True when the guard faces `source` (where the blow comes from). */
export function guardFaces(root: BasePart, source: Vector3): boolean {
	const look = root.CFrame.LookVector;
	const front = new Vector3(look.X, 0, look.Z);
	const toward = new Vector3(source.X - root.Position.X, 0, source.Z - root.Position.Z);
	if (front.Magnitude < 0.05 || toward.Magnitude < 0.05) {
		return true;
	}
	return front.Unit.Dot(toward.Unit) >= GUARD.front;
}
