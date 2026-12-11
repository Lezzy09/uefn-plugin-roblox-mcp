import { Clip, Pose } from "../anim";

/**
 * The punch combo: left jab, right cross, left hook, rising right uppercut (the finisher).
 * Each punch snaps out in ~0.08 s (the hit lands at the "Hit" marker), holds a beat, then returns to guard.
 * Angles follow anim/types.ts: shoulder pitch 90 = arm straight forward; root yaw > 0 turns the chest left.
 */

/** Fists up near the chin, knees soft. Every punch starts and ends here. */
export const guard: Pose = {
	root: { pos: new Vector3(0, -0.22, 0), pitch: -6, yaw: 10 },
	waist: { yaw: 6 },
	neck: { pitch: 6, yaw: -12 },
	leftShoulder: { pitch: 62, yaw: -10, roll: 12 },
	leftElbow: { pitch: 112 },
	rightShoulder: { pitch: 52, yaw: 12, roll: -14 },
	rightElbow: { pitch: 122 },
	leftHip: { pitch: 14, roll: 6 },
	rightHip: { pitch: -10, roll: -6 },
	leftKnee: { pitch: -20 },
	rightKnee: { pitch: -16 },
	leftWrist: { pitch: -8 },
	rightWrist: { pitch: -8 },
};

/** Left jab, arm fully out, chest turned right behind it. */
const jabOut: Pose = {
	root: { pos: new Vector3(0, -0.26, -0.22), pitch: -10, yaw: -16 },
	waist: { yaw: -10 },
	neck: { pitch: 8, yaw: 20 },
	leftShoulder: { pitch: 94, yaw: 6, roll: 2 },
	leftElbow: { pitch: 4 },
	rightShoulder: { pitch: 56, yaw: 14, roll: -16 },
	rightElbow: { pitch: 124 },
	leftHip: { pitch: 22, roll: 6 },
	rightHip: { pitch: -16, roll: -6 },
	leftKnee: { pitch: -26 },
	rightKnee: { pitch: -12 },
	leftWrist: { pitch: 2 },
	rightWrist: { pitch: -8 },
};

/** Right cross: the hips and shoulders turn left so the right fist reaches further. */
const crossOut: Pose = {
	root: { pos: new Vector3(0, -0.3, -0.34), pitch: -14, yaw: 30 },
	waist: { yaw: 18 },
	neck: { pitch: 10, yaw: -34 },
	rightShoulder: { pitch: 96, yaw: -20, roll: -4 },
	rightElbow: { pitch: 2 },
	leftShoulder: { pitch: 48, yaw: -14, roll: 22 },
	leftElbow: { pitch: 118 },
	leftHip: { pitch: 26, yaw: -10, roll: 8 },
	rightHip: { pitch: -20, yaw: -8, roll: -8 },
	leftKnee: { pitch: -30 },
	rightKnee: { pitch: -10 },
	rightWrist: { pitch: 2 },
	leftWrist: { pitch: -8 },
};

/** Left hook wound up: shoulders turned left, left elbow out to the side. */
const hookLoad: Pose = {
	root: { pos: new Vector3(0, -0.32, 0.04), pitch: -8, yaw: 26 },
	waist: { yaw: 16 },
	neck: { pitch: 8, yaw: -26 },
	leftShoulder: { pitch: 58, yaw: 30, roll: 58 },
	leftElbow: { pitch: 96 },
	rightShoulder: { pitch: 56, yaw: 14, roll: -16 },
	rightElbow: { pitch: 124 },
	leftHip: { pitch: 18, roll: 8 },
	rightHip: { pitch: -12, roll: -8 },
	leftKnee: { pitch: -28 },
	rightKnee: { pitch: -18 },
};

/** Left hook landed: the whole body whipped right, arm bent at a right angle across the front. */
const hookOut: Pose = {
	root: { pos: new Vector3(0, -0.34, -0.26), pitch: -12, yaw: -40, roll: 4 },
	waist: { yaw: -24 },
	neck: { pitch: 8, yaw: 40 },
	leftShoulder: { pitch: 88, yaw: -46, roll: 34 },
	leftElbow: { pitch: 88 },
	rightShoulder: { pitch: 50, yaw: 16, roll: -18 },
	rightElbow: { pitch: 124 },
	leftHip: { pitch: 24, yaw: 14, roll: 8 },
	rightHip: { pitch: -16, yaw: 12, roll: -8 },
	leftKnee: { pitch: -30 },
	rightKnee: { pitch: -14 },
};

/** Uppercut load: deep crouch, right fist dropped to the hip, body coiled right. */
const upperLoad: Pose = {
	root: { pos: new Vector3(0, -0.72, 0.12), pitch: -18, yaw: -22, roll: 4 },
	waist: { pitch: -6, yaw: -14 },
	neck: { pitch: 16, yaw: 24 },
	rightShoulder: { pitch: 6, yaw: 10, roll: -18 },
	rightElbow: { pitch: 92 },
	leftShoulder: { pitch: 64, yaw: -12, roll: 16 },
	leftElbow: { pitch: 112 },
	leftHip: { pitch: 40, roll: 10 },
	rightHip: { pitch: -6, roll: -10 },
	leftKnee: { pitch: -62 },
	rightKnee: { pitch: -50 },
	rightWrist: { pitch: -20 },
};

/** Uppercut: legs drive the body up and left, the right fist goes up past the face. */
const upperOut: Pose = {
	root: { pos: new Vector3(0, 0.25, -0.3), pitch: 8, yaw: 30, roll: -4 },
	waist: { pitch: 6, yaw: 18 },
	neck: { pitch: -16, yaw: -26 },
	rightShoulder: { pitch: 152, yaw: -18, roll: -8 },
	rightElbow: { pitch: 34 },
	leftShoulder: { pitch: 30, yaw: -10, roll: 26 },
	leftElbow: { pitch: 96 },
	leftHip: { pitch: 10, roll: 6 },
	rightHip: { pitch: -24, roll: -8 },
	leftKnee: { pitch: -8 },
	rightKnee: { pitch: -6 },
	rightWrist: { pitch: 10 },
};

/** Finish of the uppercut: the body comes down and settles, the fist still high. */
const upperSettle: Pose = {
	root: { pos: new Vector3(0, -0.18, -0.2), pitch: 2, yaw: 24, roll: -2 },
	waist: { pitch: 2, yaw: 14 },
	neck: { pitch: -6, yaw: -20 },
	rightShoulder: { pitch: 128, yaw: -14, roll: -10 },
	rightElbow: { pitch: 46 },
	leftShoulder: { pitch: 40, yaw: -10, roll: 22 },
	leftElbow: { pitch: 104 },
	leftHip: { pitch: 16, roll: 6 },
	rightHip: { pitch: -16, roll: -8 },
	leftKnee: { pitch: -22 },
	rightKnee: { pitch: -14 },
};

function punch(out: Pose, hitAt: number, load?: Pose): Clip {
	const keys = [{ at: 0, pose: load ?? guard, ease: "out" as const }];
	return {
		blendIn: 0.04,
		blendOut: 0.16,
		overlap: 0.6,
		markers: [{ name: "Hit", at: hitAt }],
		keys: [
			...keys,
			{ at: hitAt - 0.01, pose: out, ease: "snap" },
			{ at: hitAt + 0.08, pose: out, ease: "linear" },
			{ at: hitAt + 0.26, pose: guard, ease: "inOut" },
		],
	};
}

export const JAB1_CLIP: Clip = punch(jabOut, 0.11);
export const JAB2_CLIP: Clip = punch(crossOut, 0.11);
export const JAB3_CLIP: Clip = punch(hookOut, 0.13, hookLoad);

export const JAB4_CLIP: Clip = {
	blendIn: 0.05,
	blendOut: 0.25,
	overlap: 0.8,
	markers: [{ name: "Hit", at: 0.2 }],
	keys: [
		{ at: 0, pose: guard, ease: "out" },
		{ at: 0.12, pose: upperLoad, ease: "in" },
		{ at: 0.2, pose: upperOut, ease: "snap" },
		{ at: 0.34, pose: upperOut, ease: "linear" },
		{ at: 0.55, pose: upperSettle, ease: "out" },
		{ at: 0.8, pose: guard, ease: "inOut" },
	],
};

/** Guard: forearms up and crossed in front of the face, knees bent, chin tucked. */
const guardUp: Pose = {
	root: { pos: new Vector3(0, -0.38, 0.05), pitch: -12, yaw: 4 },
	waist: { pitch: -4 },
	neck: { pitch: 14 },
	leftShoulder: { pitch: 84, yaw: -26, roll: 34 },
	leftElbow: { pitch: 124 },
	rightShoulder: { pitch: 92, yaw: 26, roll: -38 },
	rightElbow: { pitch: 118 },
	leftHip: { pitch: 22, roll: 8 },
	rightHip: { pitch: -8, roll: -8 },
	leftKnee: { pitch: -36 },
	rightKnee: { pitch: -28 },
	leftWrist: { pitch: -12 },
	rightWrist: { pitch: -12 },
};

/** Held as long as the guard is up (stop the handle to drop it). */
export const GUARD_CLIP: Clip = {
	blendIn: 0.07,
	blendOut: 0.14,
	hold: 3600,
	overlap: 0.4,
	keys: [{ at: 0, pose: guardUp, ease: "out" }],
};
