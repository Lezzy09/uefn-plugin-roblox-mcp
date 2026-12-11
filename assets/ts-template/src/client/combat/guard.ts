import { CollectionService, Players, RunService, Workspace } from "@rbxts/services";
import { GUARD } from "shared/guard";
import { clientNet } from "shared/net";
import { ClipHandle, play } from "../anim";
import { freezeClip } from "../anim/player";
import { freezeCaster } from "../abilities/casts";
import { GUARD_CLIP } from "../abilities/comboPoses";
import { playSfxAt } from "../fx/sfx";
import { burst, Palette, shake, shockwave, sprite } from "../vfx";
import { isLocked, lockUntil, unlock } from "./lock";

/**
 * The guard. The local player raises it at once (pose, movement locked, body turned with the camera) and tells
 * the server; the server's "Guarding" tag is the truth: no tag soon after, or the tag removed (a break), drops
 * it here too. Everyone else's guard pose follows the tag.
 */

const BLOCK_PALETTE: Palette = ["#FFFFFF", "#CFE8FF", "#6FB6FF"];
const BREAK_PALETTE: Palette = ["#FFFFFF", "#9FD4FF", "#3F7FD6"];
/** Seconds the server has to confirm a raised guard. */
const CONFIRM_WAIT = 0.6;
const GUARD_TINT = Color3.fromHex("#8CC8FF");

const poses = new Map<Model, ClipHandle>();
let raised = false;
let turnConn: RBXScriptConnection | undefined;

function localCharacter(): Model | undefined {
	return Players.LocalPlayer.Character;
}

function showPose(character: Model, on: boolean): void {
	const current = poses.get(character);
	if (on && current === undefined) {
		poses.set(character, play(character, GUARD_CLIP));
	} else if (!on && current !== undefined) {
		current.stop(0.14);
		poses.delete(character);
	}
}

/** While guarding, the body faces where the camera looks, so the guard can be aimed. */
function turnWithCamera(): void {
	turnConn?.Disconnect();
	turnConn = RunService.RenderStepped.Connect(() => {
		const root = localCharacter()?.FindFirstChild("HumanoidRootPart");
		const camera = Workspace.CurrentCamera;
		if (root === undefined || !root.IsA("BasePart") || camera === undefined) {
			return;
		}
		const look = camera.CFrame.LookVector;
		const flat = new Vector3(look.X, 0, look.Z);
		if (flat.Magnitude > 0.05) {
			root.CFrame = CFrame.lookAt(root.Position, root.Position.add(flat.Unit));
		}
	});
}

function lower(tellServer: boolean): void {
	if (!raised) {
		return;
	}
	raised = false;
	turnConn?.Disconnect();
	turnConn = undefined;
	unlock("guard");
	const character = localCharacter();
	if (character !== undefined) {
		showPose(character, false);
	}
	if (tellServer) {
		clientNet.send("setGuard", false);
	}
}

export function isGuarding(): boolean {
	return raised;
}

/** The guard key went down (true) or up (false). */
export function holdGuard(on: boolean): void {
	if (!on) {
		lower(true);
		return;
	}
	const character = localCharacter();
	const humanoid = character?.FindFirstChildOfClass("Humanoid");
	if (raised || character === undefined || humanoid === undefined || humanoid.Health <= 0) {
		return;
	}
	if (isLocked("cast") || isLocked("stun")) {
		return;
	}
	raised = true;
	lockUntil("guard", Workspace.GetServerTimeNow() + 3600);
	showPose(character, true);
	turnWithCamera();
	clientNet.send("setGuard", true);
	task.delay(CONFIRM_WAIT, () => {
		if (raised && localCharacter() === character && !CollectionService.HasTag(character, GUARD.tag)) {
			lower(false);
		}
	});
}

function onGuarded(victim: Model, attacker: Player, _id: unknown, outcome: "blocked" | "broken", push: Vector3): void {
	const root = victim.FindFirstChild("HumanoidRootPart");
	if (root === undefined || !root.IsA("BasePart")) {
		return;
	}
	const toward = push.Magnitude > 0.05 ? push.Unit.mul(-1) : root.CFrame.LookVector;
	const at = root.Position.add(toward.mul(1.6)).add(new Vector3(0, 0.8, 0));
	const me = Players.LocalPlayer;
	if (outcome === "blocked") {
		// A blue ring where the blow met the arms: reads as "blocked" at a glance, even from far.
		sprite("ring", at, { size: 3.5, grow: 2.4, life: 0.22, tint: GUARD_TINT, brightness: 3, fadeOut: 0.7 });
		sprite("impact", at, { size: 3, grow: 1.3, life: 0.1, tint: GUARD_TINT, rotation: math.random() * 360 });
		shockwave(at, 4.5, { duration: 0.18, palette: BLOCK_PALETTE });
		burst("sparks", at, { count: 8, scale: 0.9, palette: BLOCK_PALETTE, direction: toward });
		playSfxAt("block", at);
		freezeCaster(attacker, GUARD.blockedHitStop);
		freezeClip(victim, GUARD.blockedHitStop);
		if (victim === me.Character) {
			task.delay(GUARD.blockedHitStop, () => {
				if (root.Parent !== undefined) {
					root.AssemblyLinearVelocity = root.AssemblyLinearVelocity.add(push);
				}
			});
		}
	} else {
		sprite("ring", at, { size: 5, grow: 3.2, life: 0.32, tint: GUARD_TINT, brightness: 4, fadeOut: 0.7 });
		shockwave(at, 8, { duration: 0.3, palette: BREAK_PALETTE });
		burst("sparks", at, { count: 16, scale: 1.3, palette: BREAK_PALETTE });
		burst("flash", at, { count: 2, scale: 1.1, palette: BREAK_PALETTE });
		playSfxAt("guardBreak", at);
	}
	if (attacker === me || victim === me.Character) {
		shake(outcome === "blocked" ? 0.1 : 0.3, 0.12, at);
	}
}

let started = false;

export function startGuard(): void {
	if (started) {
		return;
	}
	started = true;
	const tagged = (instance: Instance, on: boolean) => {
		if (!instance.IsA("Model")) {
			return;
		}
		if (instance === localCharacter()) {
			// The server dropped (broke) the guard: drop it here too.
			if (!on) {
				lower(false);
			}
			return;
		}
		showPose(instance, on);
	};
	CollectionService.GetInstanceAddedSignal(GUARD.tag).Connect((i) => tagged(i, true));
	CollectionService.GetInstanceRemovedSignal(GUARD.tag).Connect((i) => tagged(i, false));
	for (const instance of CollectionService.GetTagged(GUARD.tag)) {
		tagged(instance, true);
	}
	clientNet.on("guarded", onGuarded);
	Players.LocalPlayer.CharacterAdded.Connect(() => lower(false));
}
