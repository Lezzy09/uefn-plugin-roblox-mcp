import { UpgradeId } from "./config";

/** Every word the player reads. Translate the game here. */
export const TEXT = {
	gameName: "Coin Rush",
	loading: "Loading your progress",
	coins: "Coins",
	shop: "Upgrades",
	settings: "Settings",
	close: "Close",
	level: "Level",
	max: "Max",
	music: "Music",
	effects: "Sound effects",
	motion: "Screen effects",
	on: "On",
	off: "Off",
	welcome: "Collect coins, then buy upgrades",
	bought: "Upgrade bought",
	notEnough: "Not enough coins",
	tryAgain: "That did not work. Try again",
	notSaved: "Your progress may not be saved right now",
	loadFailed: "We could not load your progress. Please join again",
	upgrades: {
		speed: { name: "Faster feet", description: "Run faster" },
		jump: { name: "Higher jump", description: "Reach higher places" },
		value: { name: "Richer coins", description: "Each coin is worth more" },
	} satisfies Record<UpgradeId, { name: string; description: string }>,
};
