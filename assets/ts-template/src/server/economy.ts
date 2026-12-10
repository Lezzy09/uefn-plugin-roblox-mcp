import { findUpgrade, upgradeCost } from "shared/config";
import { BuyResult, serverNet } from "shared/net";
import * as data from "./data";
import * as limits from "./limits";

function isFiniteNumber(value: unknown): value is number {
	return typeIs(value, "number") && value === value && value !== math.huge && value !== -math.huge;
}

/** Awards coins to an active player profile. Returns false if the player has no active profile or amount is invalid. */
export function addCoins(player: Player, amount: number): boolean {
	if (!isFiniteNumber(amount) || amount <= 0) {
		return false;
	}
	const whole = math.floor(amount);
	if (whole <= 0) {
		return false;
	}

	const updated = data.update(player, (state) => {
		state.coins = math.min(data.MAX_SAFE_COINS, state.coins + whole);
	});
	return updated !== undefined;
}

/** Validates and purchases one level of an upgrade in a single non-yielding step. */
export function buyUpgrade(player: Player, id: unknown): BuyResult {
	if (!typeIs(id, "string")) {
		return { ok: false, reason: "tryAgain" };
	}

	const upgrade = findUpgrade(id);
	if (upgrade === undefined) {
		return { ok: false, reason: "tryAgain" };
	}

	let failReason: "notEnough" | "max" | "tryAgain" = "tryAgain";
	const nextState = data.update(player, (state) => {
		const level = state.upgrades[upgrade.id];
		if (level >= upgrade.maxLevel) {
			failReason = "max";
			return false;
		}
		const price = upgradeCost(upgrade, level);
		if (state.coins < price) {
			failReason = "notEnough";
			return false;
		}
		state.coins -= price;
		state.upgrades[upgrade.id] = level + 1;
		return true;
	});

	if (nextState === undefined) {
		return { ok: false, reason: failReason };
	}
	return { ok: true, state: nextState };
}

/** Validates every settings field from untrusted client input; ignores bad payloads silently. */
export function saveSettings(player: Player, rawSettings: unknown): void {
	if (!typeIs(rawSettings, "table")) {
		return;
	}

	const input = rawSettings as Record<string, unknown>;
	const rawMusic = input.music;
	const rawEffects = input.effects;
	const rawMotion = input.motion;

	if (!isFiniteNumber(rawMusic) || !isFiniteNumber(rawEffects) || !typeIs(rawMotion, "boolean")) {
		return;
	}

	const music = math.clamp(rawMusic, 0, 1);
	const effects = math.clamp(rawEffects, 0, 1);
	const motion = rawMotion;

	data.update(player, (state) => {
		if (state.settings.music === music && state.settings.effects === effects && state.settings.motion === motion) {
			return false;
		}
		state.settings.music = music;
		state.settings.effects = effects;
		state.settings.motion = motion;
		return true;
	});
}

export function start(): void {
	serverNet.answer("buyUpgrade", (player, id) => {
		if (!limits.allow(player, "buyUpgrade")) {
			return { ok: false, reason: "tryAgain" };
		}
		const [ok, result] = pcall(buyUpgrade, player, id);
		return ok ? result : { ok: false, reason: "tryAgain" };
	});

	serverNet.on("saveSettings", (player, rawSettings) => {
		if (!limits.allow(player, "saveSettings")) {
			return;
		}
		saveSettings(player, rawSettings);
	});
}
