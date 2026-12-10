import { PLUGIN_VERSION } from "./config";

const RunService = game.GetService("RunService");

export type StudioContext = "edit" | "server" | "client";

export interface PlaceInfo {
	context: StudioContext;
	place_name: string;
	place_id: number;
	game_id: number;
	plugin_version: string;
}

export function getContext(): StudioContext {
	// In edit mode both IsServer() and IsClient() are true, so check IsEdit() first.
	if (RunService.IsEdit()) {
		return "edit";
	}
	if (RunService.IsServer()) {
		return "server";
	}
	return "client";
}

export function getPlaceInfo(): PlaceInfo {
	return {
		context: getContext(),
		place_name: game.Name,
		place_id: game.PlaceId,
		game_id: game.GameId,
		plugin_version: PLUGIN_VERSION,
	};
}

/** Raises a clean user-facing error without plugin file/line prefixes. */
export function fail(message: string): never {
	error(message, 0);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	if (!typeIs(value, "table")) {
		return false;
	}
	for (const [k] of pairs(value as Map<unknown, unknown>)) {
		if (!typeIs(k, "string")) {
			return false;
		}
	}
	return true;
}

export function isArray(value: unknown): value is Array<unknown> {
	if (!typeIs(value, "table")) {
		return false;
	}
	let count = 0;
	let maxKey = 0;
	for (const [k] of pairs(value as Map<unknown, unknown>)) {
		if (!typeIs(k, "number") || k < 1 || math.floor(k) !== k) {
			return false;
		}
		count += 1;
		if (k > maxKey) {
			maxKey = k;
		}
	}
	return count === maxKey;
}

export function expectString(value: unknown, fieldName: string): string {
	if (!typeIs(value, "string")) {
		fail(`Expected "${fieldName}" to be a string, got ${typeOf(value)}.`);
	}
	return value;
}

export function expectOptionalString(value: unknown, fieldName: string): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	return expectString(value, fieldName);
}

export function expectOptionalNumber(value: unknown, fieldName: string): number | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (!typeIs(value, "number") || value !== value || value === math.huge || value === -math.huge) {
		fail(`Expected "${fieldName}" to be a finite number, got ${typeOf(value)}.`);
	}
	return value;
}

export function expectOptionalInteger(
	value: unknown,
	fieldName: string,
	defaultValue: number,
	minValue: number,
	maxValue: number,
): number {
	const num = expectOptionalNumber(value, fieldName);
	if (num === undefined) {
		return defaultValue;
	}
	if (math.floor(num) !== num) {
		fail(`Expected "${fieldName}" to be an integer, got ${num}.`);
	}
	return math.clamp(num, minValue, maxValue);
}

export function expectStringArray(value: unknown, fieldName: string): Array<string> {
	if (!isArray(value)) {
		fail(`Expected "${fieldName}" to be an array of strings.`);
	}
	const out: Array<string> = [];
	for (let i = 0; i < value.size(); i++) {
		const item = value[i];
		if (!typeIs(item, "string")) {
			fail(`Expected "${fieldName}[${i}]" to be a string, got ${typeOf(item)}.`);
		}
		out.push(item);
	}
	return out;
}
