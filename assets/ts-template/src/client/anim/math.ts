import { JointPose } from "./types";

const EPSILON = 1e-5;

/** Builds a character-frame rotation CFrame from pitch (+X), yaw (+Y), roll (-Z) in degrees. */
export function anglesToCFrame(pose: JointPose | undefined): CFrame {
	if (pose === undefined) {
		return CFrame.identity;
	}
	const pitch = pose.pitch !== undefined ? pose.pitch : 0;
	const yaw = pose.yaw !== undefined ? pose.yaw : 0;
	const roll = pose.roll !== undefined ? pose.roll : 0;
	if (pitch === 0 && yaw === 0 && roll === 0) {
		return CFrame.identity;
	}
	return CFrame.fromEulerAnglesYXZ(math.rad(pitch), math.rad(yaw), -math.rad(roll));
}

/**
 * Quaternion slerp between pure rotations `a` and `b`.
 * Uses native CFrame.Lerp inside [0, 1] and geodesic axis-angle extrapolation outside [0, 1]
 * so "back" and "snap" overshoots never clamp or gimbal-lock.
 */
export function slerpRotation(a: CFrame, b: CFrame, alpha: number): CFrame {
	if (alpha === 0) {
		return a;
	}
	if (alpha === 1) {
		return b;
	}
	if (alpha > 0 && alpha < 1) {
		return a.Lerp(b, alpha);
	}
	const delta = a.Inverse().mul(b);
	const [axis, rawAngle] = delta.ToAxisAngle();
	if (rawAngle < EPSILON || axis.Magnitude < EPSILON) {
		return b;
	}
	const angle = rawAngle > math.pi ? rawAngle - math.pi * 2 : rawAngle;
	return a.mul(CFrame.fromAxisAngle(axis.Unit, angle * alpha));
}

/** Applies a scaled rotational overshoot along the shortest arc from `fromRot` to `toRot` onto `baseRot`. */
export function applyRotOvershoot(baseRot: CFrame, fromRot: CFrame, toRot: CFrame, amount: number): CFrame {
	if (math.abs(amount) < EPSILON) {
		return baseRot;
	}
	const delta = fromRot.Inverse().mul(toRot);
	const [axis, rawAngle] = delta.ToAxisAngle();
	if (rawAngle < EPSILON || axis.Magnitude < EPSILON) {
		return baseRot;
	}
	const angle = rawAngle > math.pi ? rawAngle - math.pi * 2 : rawAngle;
	return baseRot.mul(CFrame.fromAxisAngle(axis.Unit, angle * amount));
}

/** Linear interpolation / extrapolation for Vector3 that never clamps alpha. */
export function lerpVector(a: Vector3, b: Vector3, alpha: number): Vector3 {
	if (alpha === 0) {
		return a;
	}
	if (alpha === 1) {
		return b;
	}
	return a.add(b.sub(a).mul(alpha));
}

/**
 * Conjugates a character-frame rotation (and optional translation) into a Motor6D's Transform space:
 * Transform = C0rot^-1 * (CFrame.new(pos) * rot) * C0rot.
 */
export function toMotorTransform(c0Rot: CFrame, c0RotInv: CFrame, rot: CFrame, pos?: Vector3): CFrame {
	if (pos !== undefined && (pos.X !== 0 || pos.Y !== 0 || pos.Z !== 0)) {
		return c0RotInv.mul(new CFrame(pos).mul(rot)).mul(c0Rot);
	}
	return c0RotInv.mul(rot).mul(c0Rot);
}
