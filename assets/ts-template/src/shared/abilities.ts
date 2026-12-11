/**
 * Attacks a player can use. The caster's client plays the attack at once (prediction); the server checks it,
 * resolves the hits at the same instants, and every other client plays it in sync.
 * Times are seconds from the start of the cast; keep them on the beats of the effects and the animation.
 */

/** Special attacks, each on its own key and button. */
export type SpecialId = "thunder" | "dragon";
/** The basic punch combo (left click, R2, the punch button): each press plays the next step. */
export type ComboId = "jab1" | "jab2" | "jab3" | "jab4";
export type AbilityId = SpecialId | ComboId;

/** One moment where the attack hurts: everyone inside the sphere is hit once. */
export interface AbilityHit {
	readonly at: number;
	/** Around the caster (a blast), where the attack lands, or just in front of the caster (a punch). */
	readonly center: "caster" | "aim" | "front";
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
	/** Breaks a guard instead of being blocked by it. */
	readonly guardBreak?: boolean;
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
	/** Combo step: allowed only within COMBO_WINDOW of this one. */
	readonly follows?: AbilityId;
	/** After this attack, `rest.id` waits `rest.seconds` (the pause after a combo's last hit). */
	readonly rest?: { readonly id: AbilityId; readonly seconds: number };
}

/** Seconds after a combo step during which the next press continues the combo. */
export const COMBO_WINDOW = 0.75;
export const COMBO: ReadonlyArray<ComboId> = ["jab1", "jab2", "jab3", "jab4"];
/** How far in front of the caster a "front" hit is centred. */
export const FRONT_REACH = 3.4;

function jab(id: ComboId, follows: ComboId | undefined, damage: number, at: number, stun: number): Ability {
	return {
		id,
		cooldown: 0.3,
		range: 6,
		lock: 0.26,
		facesAim: true,
		duration: 0.55,
		follows,
		hits: [
			{ at, center: "front", radius: 4.2, damage, knockback: 7, lift: 0, stun, ragdoll: false, hitStop: 0.05 },
		],
	};
}

export const ABILITIES: ReadonlyArray<Ability> = [
	jab("jab1", undefined, 4, 0.11, 0.5),
	jab("jab2", "jab1", 4, 0.11, 0.5),
	jab("jab3", "jab2", 5, 0.13, 0.55),
	{
		id: "jab4",
		cooldown: 0.3,
		range: 6,
		lock: 0.48,
		facesAim: true,
		duration: 0.85,
		follows: "jab3",
		rest: { id: "jab1", seconds: 0.9 },
		hits: [
			{
				at: 0.2,
				center: "front",
				radius: 4.6,
				damage: 9,
				knockback: 58,
				lift: 26,
				stun: 1.0,
				ragdoll: true,
				hitStop: 0.11,
				guardBreak: true,
			},
		],
	},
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
