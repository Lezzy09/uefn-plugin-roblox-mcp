import { JointName } from "./types";

/**
 * R6 and older R15 rigs use Motor6D. Newer R15 rigs (avatar joint upgrade) use AnimationConstraint, which has the
 * same Transform but takes its frame from Attachment0 instead of C0. Both are driven the same way.
 */
export type JointDriver = Motor6D | AnimationConstraint;

export interface ResolvedJoint {
	readonly name: JointName;
	readonly motor: JointDriver;
	readonly c0Rot: CFrame;
	readonly c0RotInv: CFrame;
}

export interface ResolvedRig {
	readonly joints: ReadonlyArray<ResolvedJoint>;
	readonly hasAnimator: boolean;
	/** False while a freshly streamed character still misses some joints. */
	readonly complete: boolean;
}

interface MotorSpec {
	readonly joint: JointName;
	readonly part: string;
	readonly motor: string;
}

const R6_SPECS: ReadonlyArray<MotorSpec> = [
	{ joint: "root", part: "HumanoidRootPart", motor: "RootJoint" },
	{ joint: "neck", part: "Torso", motor: "Neck" },
	{ joint: "leftShoulder", part: "Torso", motor: "Left Shoulder" },
	{ joint: "rightShoulder", part: "Torso", motor: "Right Shoulder" },
	{ joint: "leftHip", part: "Torso", motor: "Left Hip" },
	{ joint: "rightHip", part: "Torso", motor: "Right Hip" },
];

const R15_SPECS: ReadonlyArray<MotorSpec> = [
	{ joint: "root", part: "LowerTorso", motor: "Root" },
	{ joint: "waist", part: "UpperTorso", motor: "Waist" },
	{ joint: "neck", part: "Head", motor: "Neck" },
	{ joint: "leftShoulder", part: "LeftUpperArm", motor: "LeftShoulder" },
	{ joint: "rightShoulder", part: "RightUpperArm", motor: "RightShoulder" },
	{ joint: "leftElbow", part: "LeftLowerArm", motor: "LeftElbow" },
	{ joint: "rightElbow", part: "RightLowerArm", motor: "RightElbow" },
	{ joint: "leftHip", part: "LeftUpperLeg", motor: "LeftHip" },
	{ joint: "rightHip", part: "RightUpperLeg", motor: "RightHip" },
	{ joint: "leftKnee", part: "LeftLowerLeg", motor: "LeftKnee" },
	{ joint: "rightKnee", part: "RightLowerLeg", motor: "RightKnee" },
];

function findMotor(character: Model, partName: string, motorName: string): JointDriver | undefined {
	const part = character.FindFirstChild(partName);
	if (part === undefined) {
		return undefined;
	}
	const motor = part.FindFirstChild(motorName);
	if (motor !== undefined && (motor.IsA("Motor6D") || motor.IsA("AnimationConstraint"))) {
		return motor;
	}
	return undefined;
}

/** Resolves the joints (Motor6D or AnimationConstraint) and caches their live C0 rotations for either R6 or R15 characters. */
export function resolveRig(character: Model): ResolvedRig {
	const isR15 = character.FindFirstChild("LowerTorso") !== undefined;
	const specs = isR15 ? R15_SPECS : R6_SPECS;
	const joints: Array<ResolvedJoint> = [];

	for (const spec of specs) {
		const motor = findMotor(character, spec.part, spec.motor);
		if (motor === undefined) {
			continue;
		}
		const c0Rot = motor.IsA("Motor6D")
			? motor.C0.Rotation
			: (motor.Attachment0 !== undefined ? motor.Attachment0.CFrame : CFrame.identity).Rotation;
		joints.push({
			name: spec.joint,
			motor,
			c0Rot,
			c0RotInv: c0Rot.Inverse(),
		});
	}

	const humanoid = character.FindFirstChildOfClass("Humanoid");
	const hasAnimator = humanoid !== undefined && humanoid.FindFirstChildOfClass("Animator") !== undefined;
	return { joints, hasAnimator, complete: joints.size() === specs.size() };
}
