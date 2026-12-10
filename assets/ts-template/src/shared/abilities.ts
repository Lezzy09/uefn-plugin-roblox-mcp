/** Attacks a player can use. The server checks cooldowns; every client draws the effects. */

export type AbilityId = "thunder" | "dragon";

export interface Ability {
	id: AbilityId;
	cooldown: number;
	/** Studs from the player to where the attack lands. */
	range: number;
}

export const ABILITIES: ReadonlyArray<Ability> = [
	{ id: "thunder", cooldown: 6, range: 0 },
	{ id: "dragon", cooldown: 10, range: 60 },
];

export function findAbility(id: string): Ability | undefined {
	return ABILITIES.find((ability) => ability.id === id);
}
