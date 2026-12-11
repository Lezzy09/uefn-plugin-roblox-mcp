/** Game tuning. Server and client both read it; only the server's result counts. */

export type UpgradeId = "speed" | "jump" | "value";

export interface Upgrade {
	id: UpgradeId;
	baseCost: number;
	/** Each level costs this many times the one before. */
	costGrowth: number;
	maxLevel: number;
	/** Added per level: studs/s, studs of jump height, coins per pickup. */
	perLevel: number;
}

export const UPGRADES: ReadonlyArray<Upgrade> = [
	{ id: "speed", baseCost: 10, costGrowth: 1.6, maxLevel: 10, perLevel: 2 },
	{ id: "jump", baseCost: 15, costGrowth: 1.7, maxLevel: 8, perLevel: 1.5 },
	{ id: "value", baseCost: 25, costGrowth: 2, maxLevel: 10, perLevel: 1 },
];

export const COINS = {
	/** Parts with this tag are the places where coins appear. Without any, coins appear around the spawn. */
	spawnTag: "CoinSpawn",
	onMap: 20,
	respawnSeconds: 3,
	radius: 60,
	baseValue: 1,
};

export const BASE_WALK_SPEED = 16;
export const BASE_JUMP_HEIGHT = 7.2;

export function findUpgrade(id: string): Upgrade | undefined {
	return UPGRADES.find((upgrade) => upgrade.id === id);
}

/** Price of the next level when the player owns `level` levels. */
export function upgradeCost(upgrade: Upgrade, level: number): number {
	return math.floor(upgrade.baseCost * upgrade.costGrowth ** level);
}

export const TRAINING = {
	/** Dummies in front of the spawn to try attacks on alone. 0 = none. */
	dummies: 3,
	dummyHealth: 300,
	/** Seconds before a dummy that died comes back, and before a pushed dummy walks home. */
	respawnSeconds: 4,
	/** The last N dummies hold their guard (hit them from behind, or break it with the combo's last punch). */
	guardingDummies: 1,
	homeSeconds: 2.5,
};
