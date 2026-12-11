import { motionDuration } from "./pool";
import { groundSprite } from "./sprites";

export type ScorchKind = "bolt" | "fire";

const TEXTURE = { bolt: "scorchBolt", fire: "scorchFire" } as const;

/**
 * A burn mark on the ground: the hot cracks glow first, then the dark mark stays and fades.
 * Two layers of the same drawing: one lit by the scene (the mark), one self-lit (the glow) that dies early.
 */
export function scorch(kind: ScorchKind, at: Vector3, radius: number, options?: { stay?: number }): void {
	const stay = motionDuration(options?.stay !== undefined ? math.max(options.stay, 1) : 7);
	const rotation = math.random() * 360;
	groundSprite(TEXTURE[kind], at, radius, {
		rotation,
		life: stay,
		fadeIn: 0.02,
		fadeOut: 0.35,
		lightInfluence: 1,
		brightness: 1,
		grow: 1.04,
	});
	groundSprite(TEXTURE[kind], at, radius, {
		rotation,
		life: math.min(1.6, stay),
		fadeOut: 0.8,
		brightness: 2.4,
		tint: kind === "fire" ? Color3.fromRGB(255, 196, 120) : Color3.fromRGB(235, 240, 255),
	});
}
