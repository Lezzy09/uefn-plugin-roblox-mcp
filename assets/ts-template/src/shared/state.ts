import { UpgradeId } from "./config";

/** 0 to 1. */
export interface Settings {
	music: number;
	effects: number;
	/** Screen shake, bounces and particles. */
	motion: boolean;
}

/** What is saved for a player and shown by the interface. */
export interface PlayerState {
	coins: number;
	upgrades: Record<UpgradeId, number>;
	settings: Settings;
}

export const DEFAULT_STATE: PlayerState = {
	coins: 0,
	upgrades: { speed: 0, jump: 0, value: 0 },
	settings: { music: 0.4, effects: 0.8, motion: true },
};
