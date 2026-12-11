import { evalEase, evalSnapOvershoot, SNAP_SETTLE_TIME } from "./ease";
import { anglesToCFrame, applyRotOvershoot, lerpVector, slerpRotation } from "./math";
import { ALL_JOINTS, Clip, EaseName, JointName, JointPose, Pose } from "./types";

/**
 * Pure clip sampling, shared by the live player and the KeyframeSequence exporter so the published
 * animation is the same motion, frame for frame.
 */

interface BakedKey {
	readonly at: number;
	readonly ease: EaseName;
	readonly rots: ReadonlyMap<JointName, CFrame>;
	readonly rootPos: Vector3;
}

export interface BakedClip {
	readonly keys: ReadonlyArray<BakedKey>;
	readonly overlap: number;
	/** When the last key is reached and the hold ends: the fade out starts here. */
	readonly fadeStart: number;
	readonly blendIn: number;
	readonly blendOut: number;
}

export interface JointSample {
	readonly rot: CFrame;
	/** Only for "root": the visual translation in studs. */
	readonly pos: Vector3;
}

/**
 * Overlapping action: how far (s) each joint trails the body. The torso leads, the head and hands
 * arrive a few frames later and overshoot with the snap, which is what makes a hit feel heavy.
 */
const LAG: ReadonlyMap<JointName, number> = new Map<JointName, number>([
	["waist", 0.012],
	["neck", 0.045],
	["leftElbow", 0.03],
	["rightElbow", 0.03],
	["leftWrist", 0.065],
	["rightWrist", 0.065],
	["leftKnee", 0.012],
	["rightKnee", 0.012],
	["leftAnkle", 0.035],
	["rightAnkle", 0.035],
]);

const NEUTRAL: BakedKey = { at: 0, ease: "linear", rots: new Map(), rootPos: Vector3.zero };

function bakePose(pose: Pose): Map<JointName, CFrame> {
	const rots = new Map<JointName, CFrame>();
	for (const joint of ALL_JOINTS) {
		rots.set(joint, anglesToCFrame(pose[joint]));
	}
	return rots;
}

function angle(pose: JointPose | undefined, axis: "pitch" | "roll"): number {
	const value = pose !== undefined ? pose[axis] : undefined;
	return value !== undefined ? value : 0;
}

/**
 * Feet the pose did not set: flat on the ground when standing (the ankle cancels torso, hip and knee),
 * toes pointed when the body is lifted off the ground.
 */
function withFeet(pose: Pose): Pose {
	const lift = pose.root?.pos !== undefined ? pose.root.pos.Y : 0;
	const foot = (hip: JointPose | undefined, knee: JointPose | undefined): JointPose => {
		if (lift > 0.6) {
			return { pitch: -22 };
		}
		return {
			pitch: -(angle(pose.root, "pitch") + angle(hip, "pitch") + angle(knee, "pitch")),
			roll: -(angle(pose.root, "roll") + angle(hip, "roll")),
		};
	};
	return {
		...pose,
		leftAnkle: pose.leftAnkle ?? foot(pose.leftHip, pose.leftKnee),
		rightAnkle: pose.rightAnkle ?? foot(pose.rightHip, pose.rightKnee),
	};
}

/**
 * R6 has no elbows or knees: fold part of their bend into the shoulder and hip, and crouch less deep,
 * so straight R6 legs do not sink into the ground.
 */
function foldForR6(pose: Pose): Pose {
	const fold = (base: JointPose | undefined, bend: JointPose | undefined, share: number): JointPose | undefined => {
		const extra = angle(bend, "pitch") * share;
		if (extra === 0) {
			return base;
		}
		return { ...base, pitch: angle(base, "pitch") + extra };
	};
	const rootPos = pose.root?.pos;
	return {
		...pose,
		root:
			rootPos !== undefined && rootPos.Y < 0
				? { ...pose.root, pos: new Vector3(rootPos.X, rootPos.Y * 0.4, rootPos.Z) }
				: pose.root,
		leftShoulder: fold(pose.leftShoulder, pose.leftElbow, -0.35),
		rightShoulder: fold(pose.rightShoulder, pose.rightElbow, -0.35),
		leftHip: fold(pose.leftHip, pose.leftKnee, 0.5),
		rightHip: fold(pose.rightHip, pose.rightKnee, 0.5),
	};
}

export function bakeClip(clip: Clip, isR6: boolean): BakedClip {
	const keys: Array<BakedKey> = [];
	for (const key of clip.keys) {
		const pose: Pose = !isR6 ? withFeet(key.pose) : key.r6 !== undefined ? { ...key.pose, ...key.r6 } : foldForR6(key.pose);
		keys.push({
			at: key.at,
			ease: key.ease !== undefined ? key.ease : "out",
			rots: bakePose(pose),
			rootPos: pose.root?.pos !== undefined ? pose.root.pos : Vector3.zero,
		});
	}
	keys.sort((a, b) => a.at < b.at);
	const lastAt = keys.size() > 0 ? keys[keys.size() - 1].at : 0;
	return {
		keys,
		overlap: clip.overlap !== undefined ? math.max(0, clip.overlap) : 1,
		fadeStart: lastAt + (clip.hold !== undefined ? math.max(0, clip.hold) : 0),
		blendIn: math.max(0, clip.blendIn),
		blendOut: math.max(0, clip.blendOut),
	};
}

/** The pose of one joint at time t (seconds since the clip started), before any blend weight. */
export function sampleJoint(baked: BakedClip, joint: JointName, t: number): JointSample {
	const keys = baked.keys;
	const count = keys.size();
	const lag = LAG.get(joint);
	const at = lag !== undefined ? t - lag * baked.overlap : t;

	let prevIdx = 0;
	let targetIdx = 0;
	let alpha = 0;
	if (at >= keys[count - 1].at) {
		prevIdx = count - 1;
		targetIdx = count - 1;
	} else if (at > keys[0].at) {
		for (let i = 1; i < count; i += 1) {
			if (at < keys[i].at) {
				prevIdx = i - 1;
				targetIdx = i;
				const span = keys[i].at - keys[i - 1].at;
				alpha = evalEase(keys[i].ease, span > 1e-5 ? (at - keys[i - 1].at) / span : 1);
				break;
			}
		}
	}

	const prevKey = keys[prevIdx];
	const targetKey = keys[targetIdx];
	const rotA = prevKey.rots.get(joint) ?? CFrame.identity;
	const rotB = targetKey.rots.get(joint) ?? CFrame.identity;
	let rot = prevIdx === targetIdx ? rotA : slerpRotation(rotA, rotB, alpha);
	let pos = prevIdx === targetIdx ? prevKey.rootPos : lerpVector(prevKey.rootPos, targetKey.rootPos, alpha);

	// Just past a "snap" key: overshoot along the hit direction, then settle.
	if (prevKey.ease === "snap") {
		const since = at - prevKey.at;
		if (since > 0 && since < SNAP_SETTLE_TIME) {
			const amount = evalSnapOvershoot(since);
			const fromKey = prevIdx > 0 ? keys[prevIdx - 1] : NEUTRAL;
			if (amount > 0) {
				rot = applyRotOvershoot(rot, fromKey.rots.get(joint) ?? CFrame.identity, rotA, amount);
				pos = pos.add(prevKey.rootPos.sub(fromKey.rootPos).mul(amount));
			}
		}
	}
	return { rot, pos: joint === "root" ? pos : Vector3.zero };
}
