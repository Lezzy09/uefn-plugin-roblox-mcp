/** A cast playing on this client. */
export interface CastHandle {
	/** Stops it: nothing more spawns, auras and the animation fade out. */
	readonly cancel: () => void;
	/** Hit-stop on the caster: hold the animation this long. */
	readonly freeze: (seconds: number) => void;
}
