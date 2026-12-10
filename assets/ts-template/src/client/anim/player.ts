import { RunService } from "@rbxts/services";
import { isReducedMotion } from "../fx/motion";
import { evalEase, evalSnapOvershoot, SNAP_SETTLE_TIME, smoothWeight } from "./ease";
import { anglesToCFrame, applyRotOvershoot, lerpVector, slerpRotation, toMotorTransform } from "./math";
import { ResolvedRig, resolveRig } from "./rig";
import { ALL_JOINTS, Clip, ClipHandle, EaseName, JointName, Pose } from "./types";

interface BakedKey {
	readonly at: number;
	readonly ease: EaseName;
	readonly rots: ReadonlyMap<JointName, CFrame>;
	readonly rootPos: Vector3;
}

interface ActiveTrack {
	readonly character: Model;
	rig: ResolvedRig;
	readonly keys: ReadonlyArray<BakedKey>;
	readonly blendIn: number;
	readonly blendOut: number;
	readonly fadeStart: number;
	readonly totalDuration: number;
	readonly startTime: number;
	readonly connections: Array<RBXScriptConnection>;
	playing: boolean;
	stopping: boolean;
	stopStartTime: number;
	stopFadeDuration: number;
	stopStartWeight: number;
	lastWeight: number;
}

const NEUTRAL_ROTS = new Map<JointName, CFrame>();
for (const joint of ALL_JOINTS) {
	NEUTRAL_ROTS.set(joint, CFrame.identity);
}

const NEUTRAL_KEY: BakedKey = {
	at: 0,
	ease: "linear",
	rots: NEUTRAL_ROTS,
	rootPos: Vector3.zero,
};

const activeTracks = new Map<Model, ActiveTrack>();
let stepConn: RBXScriptConnection | undefined;

function bakePose(pose: Pose): Map<JointName, CFrame> {
	const rots = new Map<JointName, CFrame>();
	rots.set("root", anglesToCFrame(pose.root));
	rots.set("waist", anglesToCFrame(pose.waist));
	rots.set("neck", anglesToCFrame(pose.neck));
	rots.set("leftShoulder", anglesToCFrame(pose.leftShoulder));
	rots.set("rightShoulder", anglesToCFrame(pose.rightShoulder));
	rots.set("leftElbow", anglesToCFrame(pose.leftElbow));
	rots.set("rightElbow", anglesToCFrame(pose.rightElbow));
	rots.set("leftHip", anglesToCFrame(pose.leftHip));
	rots.set("rightHip", anglesToCFrame(pose.rightHip));
	rots.set("leftKnee", anglesToCFrame(pose.leftKnee));
	rots.set("rightKnee", anglesToCFrame(pose.rightKnee));
	return rots;
}

function bakeKeys(clip: Clip): Array<BakedKey> {
	const baked: Array<BakedKey> = [];
	for (const key of clip.keys) {
		const rootPos = key.pose.root?.pos !== undefined ? key.pose.root.pos : Vector3.zero;
		baked.push({
			at: key.at,
			ease: key.ease !== undefined ? key.ease : "out",
			rots: bakePose(key.pose),
			rootPos,
		});
	}
	baked.sort((a, b) => a.at < b.at);
	return baked;
}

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

	let raw = 1;
	if (track.blendIn > 0 && elapsed < track.blendIn) {
		raw = math.min(raw, elapsed / track.blendIn);
	}
	if (elapsed > track.fadeStart) {
		if (track.blendOut <= 0) {
			raw = 0;
		} else {
			raw = math.min(raw, 1 - (elapsed - track.fadeStart) / track.blendOut);
		}
	}
	return smoothWeight(raw);
}

function applyTrack(track: ActiveTrack, now: number): boolean {
	if (track.character.Parent === undefined) {
		return false;
	}
	const elapsed = now - track.startTime;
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

	const keys = track.keys;
	const keyCount = keys.size();

	// Locate active segment [prevKey, targetKey] for current elapsed time.
	let prevIdx = 0;
	let targetIdx = 0;
	let alpha = 0;

	if (elapsed <= keys[0].at) {
		prevIdx = 0;
		targetIdx = 0;
		alpha = 0;
	} else if (elapsed >= keys[keyCount - 1].at) {
		prevIdx = keyCount - 1;
		targetIdx = keyCount - 1;
		alpha = 0;
	} else {
		for (let i = 1; i < keyCount; i += 1) {
			if (elapsed < keys[i].at) {
				prevIdx = i - 1;
				targetIdx = i;
				const span = keys[i].at - keys[i - 1].at;
				const u = span > 1e-5 ? (elapsed - keys[i - 1].at) / span : 1;
				alpha = evalEase(keys[i].ease, u);
				break;
			}
		}
	}

	const prevKey = keys[prevIdx];
	const targetKey = keys[targetIdx];

	// If we just passed a "snap" key, overlay its 1-frame impact overshoot and settle.
	let snapAmount = 0;
	let snapFromKey: BakedKey | undefined;
	let snapToKey: BakedKey | undefined;
	if (prevKey.ease === "snap") {
		const sinceSnap = elapsed - prevKey.at;
		if (sinceSnap > 0 && sinceSnap < SNAP_SETTLE_TIME) {
			snapAmount = evalSnapOvershoot(sinceSnap);
			if (snapAmount > 0) {
				snapToKey = prevKey;
				snapFromKey = prevIdx > 0 ? keys[prevIdx - 1] : NEUTRAL_KEY;
			}
		}
	}

	const reduced = isReducedMotion();

	for (const joint of track.rig.joints) {
		if (joint.motor.Parent === undefined) {
			continue;
		}
		const rotA = prevKey.rots.get(joint.name) ?? CFrame.identity;
		const rotB = targetKey.rots.get(joint.name) ?? CFrame.identity;
		let rot = prevIdx === targetIdx ? rotA : slerpRotation(rotA, rotB, alpha);

		let pos: Vector3 | undefined;
		if (joint.name === "root") {
			let rootPos = prevIdx === targetIdx ? prevKey.rootPos : lerpVector(prevKey.rootPos, targetKey.rootPos, alpha);
			if (snapAmount > 0 && snapFromKey !== undefined && snapToKey !== undefined) {
				rootPos = rootPos.add(snapToKey.rootPos.sub(snapFromKey.rootPos).mul(snapAmount));
			}
			pos = reduced ? rootPos.mul(0.5) : rootPos;
		}

		if (snapAmount > 0 && snapFromKey !== undefined && snapToKey !== undefined) {
			const sFrom = snapFromKey.rots.get(joint.name) ?? CFrame.identity;
			const sTo = snapToKey.rots.get(joint.name) ?? CFrame.identity;
			rot = applyRotOvershoot(rot, sFrom, sTo, snapAmount);
		}

		const poseTransform = toMotorTransform(joint.c0Rot, joint.c0RotInv, rot, pos);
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
				track.rig = resolveRig(track.character);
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
export function play(character: Model, clip: Clip): ClipHandle {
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
	if (rig.joints.size() === 0 && character.FindFirstChildOfClass("Humanoid") === undefined) {
		return DEAD_HANDLE;
	}

	const keys = bakeKeys(clip);
	const lastKeyAt = keys[keys.size() - 1].at;
	const hold = clip.hold !== undefined ? math.max(0, clip.hold) : 0;
	const blendIn = math.max(0, clip.blendIn);
	const blendOut = math.max(0, clip.blendOut);
	const fadeStart = lastKeyAt + hold;
	const totalDuration = fadeStart + blendOut;

	const track: ActiveTrack = {
		character,
		rig,
		keys,
		blendIn,
		blendOut,
		fadeStart,
		totalDuration,
		startTime: os.clock(),
		connections: [],
		playing: true,
		stopping: false,
		stopStartTime: 0,
		stopFadeDuration: 0,
		stopStartWeight: 1,
		lastWeight: blendIn > 0 ? 0 : 1,
	};

	const ancestryConn = character.AncestryChanged.Connect((_, parent) => {
		if (parent === undefined || !character.IsDescendantOf(game)) {
			cleanupTrack(track, false);
		}
	});
	track.connections.push(ancestryConn);

	if (humanoid !== undefined) {
		const diedConn = humanoid.Died.Connect(() => {
			cleanupTrack(track, true);
		});
		track.connections.push(diedConn);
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
