import { RunService } from "@rbxts/services";
import { isReducedMotion } from "../fx/motion";
import { smoothWeight } from "./ease";
import { toMotorTransform } from "./math";
import { ResolvedRig, resolveRig } from "./rig";
import { BakedClip, bakeClip, sampleJoint } from "./sample";
import { Clip, ClipHandle } from "./types";

interface ActiveTrack {
	readonly character: Model;
	rig: ResolvedRig;
	baked: BakedClip;
	readonly clip: Clip;
	readonly totalDuration: number;
	startTime: number;
	/** Hit-stop: the pose holds at frozenAt until freezeUntil. */
	freezeUntil: number;
	frozenAt: number;
	readonly connections: Array<RBXScriptConnection>;
	playing: boolean;
	stopping: boolean;
	stopStartTime: number;
	stopFadeDuration: number;
	stopStartWeight: number;
	lastWeight: number;
}

const activeTracks = new Map<Model, ActiveTrack>();
let stepConn: RBXScriptConnection | undefined;

function cleanupTrack(track: ActiveTrack, resetIfNoAnimator: boolean): void {
	if (!track.playing) {
		return;
	}
	track.playing = false;
	for (const conn of track.connections) {
		conn.Disconnect();
	}
	track.connections.clear();
	if (activeTracks.get(track.character) === track) {
		activeTracks.delete(track.character);
	}
	if (resetIfNoAnimator && !track.rig.hasAnimator) {
		for (const joint of track.rig.joints) {
			if (joint.motor.Parent !== undefined) {
				joint.motor.Transform = CFrame.identity;
			}
		}
	}
	if (activeTracks.size() === 0 && stepConn !== undefined) {
		stepConn.Disconnect();
		stepConn = undefined;
	}
}

function computeWeight(track: ActiveTrack, now: number, elapsed: number): number {
	if (track.stopping) {
		if (track.stopFadeDuration <= 0) {
			return 0;
		}
		const fadeU = math.clamp((now - track.stopStartTime) / track.stopFadeDuration, 0, 1);
		return track.stopStartWeight * (1 - smoothWeight(fadeU));
	}
	const baked = track.baked;
	let raw = 1;
	if (baked.blendIn > 0 && elapsed < baked.blendIn) {
		raw = math.min(raw, elapsed / baked.blendIn);
	}
	if (elapsed > baked.fadeStart) {
		raw = baked.blendOut <= 0 ? 0 : math.min(raw, 1 - (elapsed - baked.fadeStart) / baked.blendOut);
	}
	return smoothWeight(raw);
}

function applyTrack(track: ActiveTrack, now: number): boolean {
	if (track.character.Parent === undefined) {
		return false;
	}
	const elapsed = now < track.freezeUntil ? track.frozenAt : now - track.startTime;
	if (!track.stopping && elapsed >= track.totalDuration) {
		return false;
	}
	const weight = computeWeight(track, now, elapsed);
	track.lastWeight = weight;
	if (track.stopping && weight <= 0.001) {
		return false;
	}
	if (weight <= 0) {
		return true;
	}

	const reduced = isReducedMotion();
	for (const joint of track.rig.joints) {
		if (joint.motor.Parent === undefined) {
			continue;
		}
		const sample = sampleJoint(track.baked, joint.name, elapsed);
		const pos = joint.name === "root" ? (reduced ? sample.pos.mul(0.5) : sample.pos) : undefined;
		const poseTransform = toMotorTransform(joint.c0Rot, joint.c0RotInv, sample.rot, pos);
		// Stepped runs right after Roblox's Animator: blend on top of its current Transform.
		const animatorTransform = joint.motor.Transform;
		joint.motor.Transform = weight >= 0.999 ? poseTransform : animatorTransform.Lerp(poseTransform, weight);
	}
	return true;
}

function ensureStepped(): void {
	if (stepConn !== undefined) {
		return;
	}
	stepConn = RunService.Stepped.Connect(() => {
		const now = os.clock();
		const finished: Array<ActiveTrack> = [];
		activeTracks.forEach((track) => {
			if (!track.rig.complete) {
				const wasR15 = track.rig.isR15;
				track.rig = resolveRig(track.character);
				if (track.rig.isR15 !== wasR15) {
					track.baked = bakeClip(track.clip, !track.rig.isR15);
				}
			}
			if (!applyTrack(track, now)) {
				finished.push(track);
			}
		});
		for (const track of finished) {
			cleanupTrack(track, true);
		}
	});
}

const DEAD_HANDLE: ClipHandle = {
	stop(): void {},
	isPlaying(): boolean {
		return false;
	},
};

/**
 * Plays a procedural pose clip on an R6 or R15 character, blended over the Animator in RunService.Stepped.
 * Starting a clip on a character stops any previous clip on that character.
 */
/** `startAt` starts that many seconds into the clip, to join a cast seen late. */
export function play(character: Model, clip: Clip, startAt = 0): ClipHandle {
	if (character.Parent === undefined || clip.keys.size() === 0) {
		return DEAD_HANDLE;
	}
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid !== undefined && humanoid.Health <= 0) {
		return DEAD_HANDLE;
	}
	const existing = activeTracks.get(character);
	if (existing !== undefined) {
		cleanupTrack(existing, false);
	}

	// A character that just streamed in may miss joints: keep the track and resolve again each frame.
	const rig = resolveRig(character);
	if (rig.joints.size() === 0 && humanoid === undefined) {
		return DEAD_HANDLE;
	}
	const baked = bakeClip(clip, !rig.isR15);
	const track: ActiveTrack = {
		character,
		rig,
		baked,
		clip,
		totalDuration: baked.fadeStart + baked.blendOut,
		startTime: os.clock() - math.max(0, startAt),
		freezeUntil: 0,
		frozenAt: 0,
		connections: [],
		playing: true,
		stopping: false,
		stopStartTime: 0,
		stopFadeDuration: 0,
		stopStartWeight: 1,
		lastWeight: baked.blendIn > 0 ? 0 : 1,
	};

	track.connections.push(
		character.AncestryChanged.Connect((_, parent) => {
			if (parent === undefined || !character.IsDescendantOf(game)) {
				cleanupTrack(track, false);
			}
		}),
	);
	if (humanoid !== undefined) {
		track.connections.push(humanoid.Died.Connect(() => cleanupTrack(track, true)));
	}
	activeTracks.set(character, track);
	ensureStepped();

	return {
		stop(fadeOut?: number): void {
			if (!track.playing) {
				return;
			}
			const fade = fadeOut !== undefined ? fadeOut : 0;
			if (fade <= 0) {
				cleanupTrack(track, true);
				return;
			}
			track.stopping = true;
			track.stopStartTime = os.clock();
			track.stopFadeDuration = fade;
			track.stopStartWeight = track.lastWeight > 0 ? track.lastWeight : 1;
		},
		isPlaying(): boolean {
			return track.playing;
		},
	};
}

/** Hit-stop: holds the character's current code pose for `seconds`, then the clip carries on from there. */
export function freezeClip(character: Model, seconds: number): void {
	const track = activeTracks.get(character);
	if (track === undefined || seconds <= 0) {
		return;
	}
	const now = os.clock();
	if (now < track.freezeUntil) {
		track.startTime += seconds;
		track.freezeUntil += seconds;
		return;
	}
	track.frozenAt = now - track.startTime;
	track.freezeUntil = now + seconds;
	track.startTime += seconds;
}
