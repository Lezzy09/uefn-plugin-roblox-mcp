import { Clip, Pose } from "../anim";

/** Neutral standing rest pose (all joints zeroed). */
export const recover: Pose = {};

// ---------------------------------------------------------------------------
// Thunder poses (see reference/sheet_1.png)
// ---------------------------------------------------------------------------

/** Low grounded crouch with knees bent and fists pulled low to gather charge. */
export const crouchCharge: Pose = {
	root: { pos: new Vector3(0, -0.78, 0.12), pitch: -20, yaw: 0, roll: 0 },
	waist: { pitch: -12 },
	neck: { pitch: 24 },
	leftShoulder: { pitch: -20, roll: 24 },
	rightShoulder: { pitch: -20, roll: -24 },
	leftElbow: { pitch: 60 },
	rightElbow: { pitch: 60 },
	leftHip: { pitch: 46, roll: 14 },
	rightHip: { pitch: 46, roll: -14 },
	leftKnee: { pitch: -70 },
	rightKnee: { pitch: -70 },
	leftWrist: { pitch: -28 },
	rightWrist: { pitch: -28 },
};

/** Slight alternating charge tremor (frame A). */
export const crouchShakeA: Pose = {
	root: { pos: new Vector3(-0.07, -0.84, 0.14), pitch: -22, yaw: -2, roll: -3 },
	waist: { pitch: -14, roll: -2 },
	neck: { pitch: 26 },
	leftShoulder: { pitch: -24, roll: 28 },
	rightShoulder: { pitch: -18, roll: -22 },
	leftElbow: { pitch: 64 },
	rightElbow: { pitch: 64 },
	leftHip: { pitch: 48, roll: 15 },
	rightHip: { pitch: 48, roll: -15 },
	leftKnee: { pitch: -74 },
	rightKnee: { pitch: -74 },
	leftWrist: { pitch: -32 },
	rightWrist: { pitch: -24 },
};

/** Slight alternating charge tremor (frame B). */
export const crouchShakeB: Pose = {
	root: { pos: new Vector3(0.07, -0.82, 0.14), pitch: -21, yaw: 2, roll: 3 },
	waist: { pitch: -13, roll: 2 },
	neck: { pitch: 25 },
	leftShoulder: { pitch: -18, roll: 22 },
	rightShoulder: { pitch: -24, roll: -28 },
	leftElbow: { pitch: 66 },
	rightElbow: { pitch: 66 },
	leftHip: { pitch: 48, roll: 15 },
	rightHip: { pitch: 48, roll: -15 },
	leftKnee: { pitch: -74 },
	rightKnee: { pitch: -74 },
	leftWrist: { pitch: -24 },
	rightWrist: { pitch: -32 },
};

/** Mid-ascent transition lifting off the ground as energy surges upward. */
export const floatRise: Pose = {
	root: { pos: new Vector3(0, 1.8, 0), pitch: 4 },
	waist: { pitch: 6 },
	neck: { pitch: 12 },
	leftShoulder: { pitch: -10, roll: 46 },
	rightShoulder: { pitch: -10, roll: -46 },
	leftElbow: { pitch: 28 },
	rightElbow: { pitch: 28 },
	leftHip: { pitch: -10, roll: 12 },
	rightHip: { pitch: -14, roll: -12 },
	leftKnee: { pitch: -24 },
	rightKnee: { pitch: -32 },
};

/** Floating 3 studs high with arms spread wide and chest open to the storm. */
export const floatSpread: Pose = {
	root: { pos: new Vector3(0, 3.0, 0), pitch: 12 },
	waist: { pitch: 12 },
	neck: { pitch: 18 },
	leftShoulder: { pitch: -16, roll: 68 },
	rightShoulder: { pitch: -16, roll: -68 },
	leftElbow: { pitch: 18 },
	rightElbow: { pitch: 18 },
	leftHip: { pitch: -12, roll: 16 },
	rightHip: { pitch: -18, roll: -14 },
	leftKnee: { pitch: -22 },
	rightKnee: { pitch: -30 },
	leftWrist: { pitch: 14, roll: 10 },
	rightWrist: { pitch: 14, roll: -10 },
};

/** Brief aerial coil right before thrusting the right arm to the sky. */
export const floatCoil: Pose = {
	root: { pos: new Vector3(0, 3.2, 0), pitch: 4, yaw: -12 },
	waist: { pitch: 4, yaw: -10 },
	neck: { pitch: 18, yaw: 12 },
	leftShoulder: { pitch: -14, roll: 54 },
	rightShoulder: { pitch: 46, roll: -30 },
	leftElbow: { pitch: 30 },
	rightElbow: { pitch: 82 },
	leftHip: { pitch: -10, roll: 14 },
	rightHip: { pitch: -16, roll: -14 },
	leftKnee: { pitch: -26 },
	rightKnee: { pitch: -34 },
	rightWrist: { pitch: -34 },
	leftWrist: { pitch: 10 },
};

/** Right arm violently thrust straight to the sky on the exact bolt strike frame. */
export const armToSky: Pose = {
	root: { pos: new Vector3(0, 3.0, 0), pitch: 14, yaw: -18, roll: -6 },
	waist: { pitch: 10, yaw: -12 },
	neck: { pitch: 26, yaw: 16 },
	rightShoulder: { pitch: 170, roll: -16 },
	rightElbow: { pitch: 6 },
	leftShoulder: { pitch: -28, roll: 48 },
	leftElbow: { pitch: 22 },
	leftHip: { pitch: -14, roll: 18 },
	rightHip: { pitch: 8, roll: -14 },
	leftKnee: { pitch: -28 },
	rightKnee: { pitch: -20 },
	rightWrist: { pitch: 18 },
	leftWrist: { pitch: -16 },
};

/** Held floating sky-call as the explosion dome booms below. */
export const armToSkyHold: Pose = {
	root: { pos: new Vector3(0, 2.5, 0), pitch: 10, yaw: -14, roll: -4 },
	waist: { pitch: 8, yaw: -10 },
	neck: { pitch: 20, yaw: 14 },
	rightShoulder: { pitch: 164, roll: -18 },
	rightElbow: { pitch: 10 },
	leftShoulder: { pitch: -22, roll: 42 },
	leftElbow: { pitch: 26 },
	leftHip: { pitch: -10, roll: 16 },
	rightHip: { pitch: 6, roll: -14 },
	leftKnee: { pitch: -24 },
	rightKnee: { pitch: -18 },
	rightWrist: { pitch: 10 },
	leftWrist: { pitch: -12 },
};

/** Heavy drop landing into a wide power stance inside the smoking crater. */
export const slamLand: Pose = {
	root: { pos: new Vector3(0, -0.78, -0.1), pitch: -18 },
	waist: { pitch: -10 },
	neck: { pitch: 20 },
	leftShoulder: { pitch: -18, roll: 42 },
	rightShoulder: { pitch: 22, roll: -38 },
	leftElbow: { pitch: 38 },
	rightElbow: { pitch: 34 },
	leftHip: { pitch: 44, roll: 22 },
	rightHip: { pitch: 44, roll: -22 },
	leftKnee: { pitch: -68 },
	rightKnee: { pitch: -68 },
	leftWrist: { pitch: -20 },
	rightWrist: { pitch: -24 },
};

/** Rebound out of deep landing compression into a steady wide battle stance. */
export const slamLandSettle: Pose = {
	root: { pos: new Vector3(0, -0.42, 0), pitch: -10 },
	waist: { pitch: -6 },
	neck: { pitch: 12 },
	leftShoulder: { pitch: -10, roll: 26 },
	rightShoulder: { pitch: 12, roll: -24 },
	leftElbow: { pitch: 26 },
	rightElbow: { pitch: 24 },
	leftHip: { pitch: 28, roll: 18 },
	rightHip: { pitch: 28, roll: -18 },
	leftKnee: { pitch: -44 },
	rightKnee: { pitch: -44 },
};

// ---------------------------------------------------------------------------
// Dragon poses (see reference/sheet_2.png)
// ---------------------------------------------------------------------------

/** Torso twisted right, right fist cocked far back, left arm extended forward aiming. */
export const punchWindUp: Pose = {
	root: { pos: new Vector3(0, -0.45, 0.15), pitch: -8, yaw: -34, roll: 4 },
	waist: { pitch: -6, yaw: -22 },
	neck: { pitch: 10, yaw: 44 },
	rightShoulder: { pitch: -46, roll: -24 },
	rightElbow: { pitch: 76 },
	leftShoulder: { pitch: 82, yaw: 28, roll: 14 },
	leftElbow: { pitch: 22 },
	leftHip: { pitch: 32, yaw: 24, roll: 14 },
	rightHip: { pitch: -16, yaw: 18, roll: -16 },
	leftKnee: { pitch: -44 },
	rightKnee: { pitch: -34 },
	rightWrist: { pitch: -30 },
	leftWrist: { pitch: 12 },
};

/** Peak compressed coil right before the dragon punch explodes forward. */
export const punchWindUpDeep: Pose = {
	root: { pos: new Vector3(0, -0.58, 0.24), pitch: -12, yaw: -42, roll: 6 },
	waist: { pitch: -6, yaw: -24 },
	neck: { pitch: 12, yaw: 50 },
	rightShoulder: { pitch: -60, roll: -26 },
	rightElbow: { pitch: 86 },
	leftShoulder: { pitch: 86, yaw: 34, roll: 12 },
	leftElbow: { pitch: 24 },
	leftHip: { pitch: 38, yaw: 28, roll: 16 },
	rightHip: { pitch: -20, yaw: 22, roll: -18 },
	leftKnee: { pitch: -54 },
	rightKnee: { pitch: -42 },
	rightWrist: { pitch: -40 },
	leftWrist: { pitch: 16 },
};

/** Violent full-extension punch lunge on the fireball release frame. */
export const punchExtend: Pose = {
	root: { pos: new Vector3(0, -0.52, -0.45), pitch: -18, yaw: 34, roll: -5 },
	waist: { pitch: -8, yaw: 22 },
	neck: { pitch: 18, yaw: -44 },
	rightShoulder: { pitch: 96, yaw: -32, roll: -6 },
	rightElbow: { pitch: 6 },
	leftShoulder: { pitch: -46, roll: 28 },
	leftElbow: { pitch: 76 },
	leftHip: { pitch: 42, yaw: -24, roll: 14 },
	rightHip: { pitch: -24, yaw: -18, roll: -18 },
	leftKnee: { pitch: -56 },
	rightKnee: { pitch: -22 },
	rightWrist: { pitch: 4 },
	leftWrist: { pitch: -30 },
};

/** Solid commanding extended punch held while the fire dragon erupts and coils. */
export const punchHold: Pose = {
	root: { pos: new Vector3(0, -0.44, -0.35), pitch: -15, yaw: 30, roll: -4 },
	waist: { pitch: -6, yaw: 18 },
	neck: { pitch: 16, yaw: -38 },
	rightShoulder: { pitch: 94, yaw: -28, roll: -8 },
	rightElbow: { pitch: 10 },
	leftShoulder: { pitch: -40, roll: 26 },
	leftElbow: { pitch: 70 },
	leftHip: { pitch: 36, yaw: -22, roll: 14 },
	rightHip: { pitch: -20, yaw: -16, roll: -16 },
	leftKnee: { pitch: -48 },
	rightKnee: { pitch: -20 },
	rightWrist: { pitch: 2 },
	leftWrist: { pitch: -26 },
};

/** Subtle upward lift tracking the fire dragon at the top of its high S-curve. */
export const punchCommand: Pose = {
	root: { pos: new Vector3(0, -0.38, -0.3), pitch: -10, yaw: 28, roll: -3 },
	waist: { pitch: -4, yaw: 16 },
	neck: { pitch: 22, yaw: -36 },
	rightShoulder: { pitch: 108, yaw: -28, roll: -8 },
	rightElbow: { pitch: 10 },
	leftShoulder: { pitch: -34, roll: 28 },
	leftElbow: { pitch: 64 },
	leftHip: { pitch: 32, yaw: -20, roll: 14 },
	rightHip: { pitch: -18, yaw: -14, roll: -16 },
	leftKnee: { pitch: -42 },
	rightKnee: { pitch: -18 },
};

/** Sharp downward/forward drive cueing the dragon's dive. */
export const punchDrive: Pose = {
	root: { pos: new Vector3(0, -0.54, -0.44), pitch: -22, yaw: 34, roll: -5 },
	waist: { pitch: -10, yaw: 20 },
	neck: { pitch: 20, yaw: -44 },
	rightShoulder: { pitch: 82, yaw: -30, roll: -6 },
	rightElbow: { pitch: 6 },
	leftShoulder: { pitch: -48, roll: 30 },
	leftElbow: { pitch: 78 },
	leftHip: { pitch: 44, yaw: -24, roll: 16 },
	rightHip: { pitch: -24, yaw: -18, roll: -18 },
	leftKnee: { pitch: -58 },
	rightKnee: { pitch: -24 },
	rightWrist: { pitch: -6 },
	leftWrist: { pitch: -30 },
};

/** Shockwave brace as the dragon explodes into the fire ring downrange. */
export const punchRecoil: Pose = {
	root: { pos: new Vector3(0, -0.36, -0.15), pitch: -6, yaw: 22, roll: -2 },
	waist: { pitch: -2, yaw: 12 },
	neck: { pitch: 10, yaw: -28 },
	rightShoulder: { pitch: 76, yaw: -20, roll: -12 },
	rightElbow: { pitch: 22 },
	leftShoulder: { pitch: -24, roll: 34 },
	leftElbow: { pitch: 46 },
	leftHip: { pitch: 26, yaw: -16, roll: 14 },
	rightHip: { pitch: -14, yaw: -12, roll: -14 },
	leftKnee: { pitch: -36 },
	rightKnee: { pitch: -18 },
};

/** Relaxing out of the lunge back toward upright combat neutral. */
export const recoverStance: Pose = {
	root: { pos: new Vector3(0, -0.14, 0), pitch: -4, yaw: 8 },
	waist: { yaw: 4 },
	neck: { pitch: 4, yaw: -10 },
	rightShoulder: { pitch: 24, roll: -12 },
	rightElbow: { pitch: 26 },
	leftShoulder: { pitch: -8, roll: 12 },
	leftElbow: { pitch: 18 },
	leftHip: { pitch: 12, roll: 8 },
	rightHip: { pitch: -6, roll: -8 },
	leftKnee: { pitch: -18 },
	rightKnee: { pitch: -14 },
};

// ---------------------------------------------------------------------------
// Clips timed frame-exact to thunder.ts (~2.2 s) and dragon.ts (~3.5 s)
// ---------------------------------------------------------------------------

/**
 * Thunder clip (~2.20 s):
 * 0.00-0.26s crouch charge + subtle shake, 0.42-0.58s rise 3 studs & spread arms during darken,
 * 0.85s snap arm to sky on bolt strike, 1.45-1.58s heavy wide-stance landing, 1.92-2.20s recover.
 */
export const THUNDER_CLIP: Clip = {
	blendIn: 0.08,
	blendOut: 0.28,
	markers: [{ name: "Bolt", at: 0.85 }],
	keys: [
		{ at: 0.0, pose: crouchCharge, ease: "out" },
		{ at: 0.1, pose: crouchShakeA, ease: "linear" },
		{ at: 0.18, pose: crouchShakeB, ease: "linear" },
		{ at: 0.26, pose: crouchShakeA, ease: "linear" },
		{ at: 0.42, pose: floatRise, ease: "inOut" },
		{ at: 0.58, pose: floatSpread, ease: "out" },
		{ at: 0.78, pose: floatCoil, ease: "in" },
		{ at: 0.85, pose: armToSky, ease: "snap" },
		{ at: 1.18, pose: armToSkyHold, ease: "out" },
		{ at: 1.45, pose: slamLand, ease: "in" },
		{ at: 1.58, pose: slamLandSettle, ease: "out" },
		{ at: 1.92, pose: recover, ease: "inOut" },
	],
};

/**
 * Dragon clip (~3.50 s):
 * 0.00-0.24s twisted wind-up, 0.30s snap punch forward on fireball release,
 * 0.45-1.40s hold & command dragon flight + dive snap, 1.75s impact recoil, 2.35-3.50s recover.
 */
export const DRAGON_CLIP: Clip = {
	blendIn: 0.08,
	blendOut: 0.45,
	markers: [
		{ name: "Release", at: 0.3 },
		{ name: "Dive", at: 1.4 },
	],
	keys: [
		{ at: 0.0, pose: punchWindUp, ease: "out" },
		{ at: 0.24, pose: punchWindUpDeep, ease: "in" },
		{ at: 0.3, pose: punchExtend, ease: "snap" },
		{ at: 0.45, pose: punchHold, ease: "out" },
		{ at: 1.15, pose: punchCommand, ease: "inOut" },
		{ at: 1.4, pose: punchDrive, ease: "snap" },
		{ at: 1.75, pose: punchRecoil, ease: "out" },
		{ at: 2.35, pose: recoverStance, ease: "inOut" },
		{ at: 3.05, pose: recover, ease: "out" },
	],
};

export { JAB1_CLIP, JAB2_CLIP, JAB3_CLIP, JAB4_CLIP } from "./comboPoses";
