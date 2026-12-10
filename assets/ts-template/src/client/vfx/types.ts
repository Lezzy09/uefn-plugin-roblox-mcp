/** Shared types for the client VFX toolkit. */

/** Colours as hex strings, light to dark: ["#FFF6C8", "#FFB12B", "#E2431D"]. */
export type Palette = ReadonlyArray<string>;

export interface Budget {
	maxParts: number;
	maxEmitters: number;
	maxBeams: number;
	maxSprites: number;
}

export interface Timeline {
	/** Stops every step not yet run. */
	cancel(): void;
}

export type BurstKind = "fire" | "sparks" | "embers" | "smoke" | "flash" | "dust" | "electric";

export interface BurstOptions {
	count?: number;
	/** Studs. Multiplies size and speed. */
	scale?: number;
	palette?: Palette;
	/** Direction the burst favours; omitted = every direction. */
	direction?: Vector3;
	/** 0 to 180 degrees around direction. */
	spread?: number;
}

export interface Aura {
	stop(): void;
}

export interface BoltOptions {
	/** Studs of sideways jitter. */
	jitter?: number;
	width?: number;
	palette?: Palette;
	/** Small side bolts. */
	branches?: number;
	/** Seconds on screen; flickers while alive. */
	duration?: number;
}

export interface ShapeOptions {
	palette?: Palette;
	duration?: number;
}
