/**
 * Guard: hold F (L2 on a gamepad, the shield button on touch). Attacks from the front then do a little damage
 * and nothing else; from behind they land as usual. A hit with `guardBreak` (the combo finisher) breaks it.
 */
export const GUARD = {
	/** Share of the damage that still goes through the guard. */
	chip: 0.2,
	/** How wide the guard covers, as the cosine to the front: 0 is the whole front half, 0.5 is 60° each side. */
	front: 0.1,
	/** A broken guard: the victim is stunned this long... */
	breakStun: 1.3,
	/** ...and cannot guard again for this long. */
	breakCooldown: 2.2,
	/** Push of a blocked hit, studs/s. */
	blockedPush: 12,
	/** Hit-stop of a blocked hit. */
	blockedHitStop: 0.05,
	/** Tag the server puts on a guarding character: every client shows the guard pose. */
	tag: "Guarding",
};
