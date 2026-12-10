/** Rig-independent joint identifiers shared across R6 and R15 characters. */
export type JointName =
	| "root"
	| "waist"
	| "neck"
	| "leftShoulder"
	| "rightShoulder"
	| "leftElbow"
	| "rightElbow"
	| "leftHip"
	| "rightHip"
	| "leftKnee"
	| "rightKnee";

/**
 * Angles in degrees in the character's local frame:
 * - pitch: around +X (right); positive swings hanging arms/legs forward and up, negative leans torso forward.
 * - yaw: around +Y (up); positive turns left, negative turns right.
 * - roll: around -Z (look); positive swings hanging limbs left (abducts left arm/leg), negative swings right.
 */
export interface JointPose {
	readonly pitch?: number;
	readonly yaw?: number;
	readonly roll?: number;
}

/** Root joint pose also accepts a visual translation in studs in the character's frame. */
export interface RootPose extends JointPose {
	readonly pos?: Vector3;
}

export interface Pose {
	readonly root?: RootPose;
	readonly waist?: JointPose;
	readonly neck?: JointPose;
	readonly leftShoulder?: JointPose;
	readonly rightShoulder?: JointPose;
	readonly leftElbow?: JointPose;
	readonly rightElbow?: JointPose;
	readonly leftHip?: JointPose;
	readonly rightHip?: JointPose;
	readonly leftKnee?: JointPose;
	readonly rightKnee?: JointPose;
}

export type EaseName = "linear" | "in" | "out" | "inOut" | "back" | "snap";

export interface KeyFrame {
	readonly at: number;
	readonly pose: Pose;
	readonly ease?: EaseName;
}

export interface Clip {
	readonly keys: ReadonlyArray<KeyFrame>;
	readonly blendIn: number;
	readonly blendOut: number;
	readonly hold?: number;
}

export interface ClipHandle {
	stop(fadeOut?: number): void;
	isPlaying(): boolean;
}

export const ALL_JOINTS: ReadonlyArray<JointName> = [
	"root",
	"waist",
	"neck",
	"leftShoulder",
	"rightShoulder",
	"leftElbow",
	"rightElbow",
	"leftHip",
	"rightHip",
	"leftKnee",
	"rightKnee",
];
