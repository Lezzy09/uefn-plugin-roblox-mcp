/**
 * Attacks a player can use. The caster's client plays the attack at once (prediction); the server checks it,
 * resolves the hits at the same instants, and every other client plays it in sync.
 * Times are seconds from the start of the cast; keep them on the beats of the effects and the animation.
 */

export type AbilityId = "thunder" | "dragon";

/** One moment where the attack hurts: everyone inside the sphere is hit once. */
export interface AbilityHit {
	readonly at: number;
	/** Around the caster (a blast) or where the attack lands. */
	readonly center: "caster" | "aim";
	readonly radius: number;
	readonly damage: number;
	/** Studs/s pushed away from the centre, and up. Strongest in the middle. */
	readonly knockback: number;
	readonly lift: number;
	/** Seconds the victim cannot move or attack. */
	readonly stun: number;
	/** The victim falls limp and gets up after the stun. */
	readonly ragdoll: boolean;
	/** Both fighters freeze this long on contact: the weight of the blow. */
	readonly hitStop: number;
}

export interface Ability {
	readonly id: AbilityId;
	readonly cooldown: number;
	/** Studs from the player to where the attack lands; 0 = on the player. */
	readonly range: number;
	/** Seconds the caster cannot move during the cast. */
	readonly lock: number;
	/** Turn the caster toward the aim when the cast starts. */
	readonly facesAim: boolean;
	/** When the effects have fully ended; later than this a client skips the cast. */
	readonly duration: number;
	readonly hits: ReadonlyArray<AbilityHit>;
}

export const ABILITIES: ReadonlyArray<Ability> = [
	{
		id: "thunder",
		cooldown: 6,
		range: 0,
		lock: 1.9,
		facesAim: false,
		duration: 2.3,
		hits: [
			{
				at: 0.85,
				center: "caster",
				radius: 20,
				damage: 28,
				knockback: 62,
				lift: 38,
				stun: 1.1,
				ragdoll: true,
				hitStop: 0.09,
			},
		],
	},
	{
		id: "dragon",
		cooldown: 10,
		range: 60,
		lock: 1.95,
		facesAim: true,
		duration: 3.6,
		hits: [
			{
				at: 1.75,
				center: "aim",
				radius: 16,
				damage: 34,
				knockback: 70,
				lift: 42,
				stun: 1.25,
				ragdoll: true,
				hitStop: 0.1,
			},
		],
	},
];

/** Longest the server rewinds a cast to the moment the caster pressed the key (covers their ping). */
export const MAX_CAST_REWIND = 0.3;

export function findAbility(id: string): Ability | undefined {
	return ABILITIES.find((ability) => ability.id === id);
}
