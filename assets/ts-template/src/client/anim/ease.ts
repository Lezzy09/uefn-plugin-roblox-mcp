import { EaseName } from "./types";

const BACK_C1 = 1.70158;
const BACK_C3 = BACK_C1 + 1;

/** Duration over which a "snap" keyframe overshoots and settles after the 1-frame impact jump. */
export const SNAP_SETTLE_TIME = 0.12;
const SNAP_OVERSHOOT_GAIN = 0.14 * 2.6;

/** Evaluates continuous easing curves on u in [0, 1]. */
export function evalEase(ease: EaseName, u: number): number {
	const t = math.clamp(u, 0, 1);
	if (ease === "linear") {
		return t;
	}
	if (ease === "in") {
		return t * t * t;
	}
	if (ease === "out") {
		const inv = 1 - t;
		return 1 - inv * inv * inv;
	}
	if (ease === "inOut") {
		if (t < 0.5) {
			return 4 * t * t * t;
		}
		const f = -2 * t + 2;
		return 1 - (f * f * f) / 2;
	}
	if (ease === "back") {
		const f = t - 1;
		return 1 + BACK_C3 * f * f * f + BACK_C1 * f * f;
	}
	// "snap" holds the anticipation pose until the exact impact timestamp, then jumps on arrival.
	return t >= 1 ? 1 : 0;
}

/**
 * Post-impact overshoot envelope for "snap" keys.
 * At d = 0 (impact frame) returns 0 (landed cleanly on the target pose in 1 frame),
 * peaks at ~0.14 around 25-30ms, then settles smoothly back to 0 at SNAP_SETTLE_TIME.
 */
export function evalSnapOvershoot(elapsedSinceSnap: number): number {
	if (elapsedSinceSnap <= 0 || elapsedSinceSnap >= SNAP_SETTLE_TIME) {
		return 0;
	}
	const u = elapsedSinceSnap / SNAP_SETTLE_TIME;
	const inv = 1 - u;
	return math.sin(u * math.pi) * inv * inv * SNAP_OVERSHOOT_GAIN;
}

/** Smoothstep [0, 1] -> [0, 1] for blend-in and blend-out weights. */
export function smoothWeight(w: number): number {
	const c = math.clamp(w, 0, 1);
	return c * c * (3 - 2 * c);
}
