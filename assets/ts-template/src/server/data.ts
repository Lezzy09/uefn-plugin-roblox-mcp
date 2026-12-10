import ProfileStore from "@rbxts/profile-store";
import { Players, RunService } from "@rbxts/services";
import { UPGRADES } from "shared/config";
import { serverNet } from "shared/net";
import { DEFAULT_STATE, PlayerState } from "shared/state";
import { TEXT } from "shared/text";
import * as limits from "./limits";

type PlayerProfile = ProfileStore.Profile<PlayerState>;
type StateListener = (player: Player, state: PlayerState) => void;

interface PlayerRecord {
	profile?: PlayerProfile;
	loading: boolean;
	leaving: boolean;
	pendingSend: boolean;
	notifiedNotSaved: boolean;
}

const STORE_NAME = "CoinRush_PlayerData_v1";
const KEY_PREFIX = "player_";
const DEFAULT_WAIT_SECONDS = 10;
const WAIT_POLL_SECONDS = 0.1;
export const MAX_SAFE_COINS = 9_007_199_254_740_991;

const records = new Map<Player, PlayerRecord>();
const listeners = new Set<StateListener>();
let flushScheduled = false;

export function deepCopy<T>(value: T): T {
	if (!typeIs(value, "table")) {
		return value;
	}
	const copy = new Map<unknown, unknown>();
	for (const [key, item] of value as unknown as Map<unknown, unknown>) {
		copy.set(key, deepCopy(item));
	}
	return copy as unknown as T;
}

function isFiniteNumber(value: unknown): value is number {
	return typeIs(value, "number") && value === value && value !== math.huge && value !== -math.huge;
}

/** Walks `template` to fix missing, wrong-type, or non-finite fields while leaving extra fields alone. */
function repair<T>(value: unknown, template: T): T {
	if (typeIs(template, "table")) {
		if (!typeIs(value, "table")) {
			return deepCopy(template);
		}
		const source = value as Map<unknown, unknown>;
		const templateMap = template as unknown as Map<unknown, unknown>;
		const result = new Map<unknown, unknown>();
		for (const [key, item] of source) {
			if (!templateMap.has(key)) {
				result.set(key, deepCopy(item));
			}
		}
		for (const [key, defaultItem] of templateMap) {
			result.set(key, repair(source.get(key), defaultItem));
		}
		return result as unknown as T;
	}
	if (typeOf(value) !== typeOf(template)) {
		return template;
	}
	if (typeIs(template, "number") && !isFiniteNumber(value)) {
		return template;
	}
	return value as T;
}

function clampState(state: PlayerState): void {
	state.coins = math.clamp(math.floor(state.coins), 0, MAX_SAFE_COINS);
	for (const upgrade of UPGRADES) {
		state.upgrades[upgrade.id] = math.clamp(math.floor(state.upgrades[upgrade.id]), 0, upgrade.maxLevel);
	}
	state.settings.music = math.clamp(state.settings.music, 0, 1);
	state.settings.effects = math.clamp(state.settings.effects, 0, 1);
}

const store = ProfileStore.New<PlayerState>(STORE_NAME, deepCopy(DEFAULT_STATE));

function isLiveServer(): boolean {
	return !RunService.IsStudio() && game.PlaceId !== 0;
}

function notifyNotSavedOnce(player: Player, record: PlayerRecord): void {
	if (!isLiveServer() || record.notifiedNotSaved || !player.IsDescendantOf(Players)) {
		return;
	}
	record.notifiedNotSaved = true;
	serverNet.send(player, "notice", "info", TEXT.notSaved);
}

function notifyListeners(player: Player, state: PlayerState): void {
	listeners.forEach((listener) => {
		listener(player, deepCopy(state));
	});
}

function flushPendingSends(): void {
	flushScheduled = false;
	for (const [player, record] of records) {
		if (!record.pendingSend) {
			continue;
		}
		record.pendingSend = false;
		if (!player.IsDescendantOf(Players)) {
			continue;
		}
		const state = getState(player);
		if (state !== undefined) {
			serverNet.send(player, "stateChanged", state);
		}
	}
}

function queueStateSend(record: PlayerRecord): void {
	record.pendingSend = true;
	if (!flushScheduled) {
		flushScheduled = true;
		RunService.Heartbeat.Once(flushPendingSends);
	}
}

function shouldUseMock(): boolean {
	if (game.PlaceId === 0) {
		return true;
	}
	while (ProfileStore.DataStoreState === "NotReady") {
		task.wait();
	}
	return ProfileStore.DataStoreState !== "Access";
}

function loadPlayer(player: Player): void {
	if (records.has(player) || !player.IsDescendantOf(Players)) {
		return;
	}

	const record: PlayerRecord = {
		loading: true,
		leaving: false,
		pendingSend: false,
		notifiedNotSaved: false,
	};
	records.set(player, record);

	const key = `${KEY_PREFIX}${player.UserId}`;
	const useMock = shouldUseMock();

	if (record.leaving || !player.IsDescendantOf(Players)) {
		record.loading = false;
		records.delete(player);
		return;
	}

	// StartSessionAsync returns nil on shutdown, cancel, or repeated DataStore failure.
	const profile = (
		useMock
			? store.Mock.StartSessionAsync(key)
			: store.StartSessionAsync(key, {
					Cancel: () => record.leaving || !player.IsDescendantOf(Players),
				})
	) as PlayerProfile | undefined;

	record.loading = false;

	if (profile === undefined) {
		records.delete(player);
		if (!record.leaving && !ProfileStore.IsClosing && player.IsDescendantOf(Players)) {
			player.Kick(TEXT.loadFailed);
		}
		return;
	}

	if (record.leaving || !player.IsDescendantOf(Players)) {
		records.delete(player);
		profile.EndSession();
		return;
	}

	profile.AddUserId(player.UserId);
	profile.Reconcile();
	const repaired = repair(profile.Data, DEFAULT_STATE);
	clampState(repaired);
	profile.Data = repaired;

	record.profile = profile;
	profile.OnSessionEnd.Connect(() => {
		if (records.get(player) === record) {
			records.delete(player);
		}
		if (!record.leaving && !ProfileStore.IsClosing && player.IsDescendantOf(Players)) {
			player.Kick(TEXT.loadFailed);
		}
	});

	notifyListeners(player, deepCopy(profile.Data));
	queueStateSend(record);

	if (useMock || ProfileStore.IsCriticalState) {
		notifyNotSavedOnce(player, record);
	}
}

function onPlayerRemoving(player: Player): void {
	const record = records.get(player);
	if (record === undefined) {
		return;
	}
	record.leaving = true;
	record.pendingSend = false;
	if (record.profile !== undefined) {
		records.delete(player);
		record.profile.EndSession();
	} else if (!record.loading) {
		records.delete(player);
	}
}

/** Returns a fresh copy of the player's saved state, or undefined if not loaded. */
export function getState(player: Player): PlayerState | undefined {
	const profile = records.get(player)?.profile;
	if (profile === undefined || !profile.IsActive()) {
		return undefined;
	}
	return deepCopy(profile.Data);
}

/** Yields up to `timeoutSeconds` (default 10 s) for the player's state to finish loading. */
export function waitForState(player: Player, timeoutSeconds = DEFAULT_WAIT_SECONDS): PlayerState | undefined {
	const deadline = os.clock() + timeoutSeconds;
	while (true) {
		const state = getState(player);
		if (state !== undefined) {
			return state;
		}
		const record = records.get(player);
		if (!player.IsDescendantOf(Players) || ProfileStore.IsClosing || (record !== undefined && record.leaving)) {
			return undefined;
		}
		if (os.clock() >= deadline) {
			return undefined;
		}
		task.wait(WAIT_POLL_SECONDS);
	}
}

/**
 * Mutates a player's active profile synchronously and queues a coalesced stateChanged send.
 * Return `false` from `mutator` to abort without notifying the client.
 */
export function update(player: Player, mutator: (state: PlayerState) => boolean | void): PlayerState | undefined {
	const record = records.get(player);
	const profile = record?.profile;
	if (record === undefined || profile === undefined || !profile.IsActive()) {
		return undefined;
	}

	const changed = mutator(profile.Data);
	if (changed === false) {
		return undefined;
	}

	const snapshot = deepCopy(profile.Data);
	notifyListeners(player, snapshot);
	queueStateSend(record);
	return snapshot;
}

export function onStateChanged(listener: StateListener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function start(): void {
	ProfileStore.OnCriticalToggle.Connect((isCritical) => {
		if (!isCritical || !isLiveServer()) {
			return;
		}
		for (const [player, record] of records) {
			if (record.profile !== undefined) {
				notifyNotSavedOnce(player, record);
			}
		}
	});

	serverNet.answer("getState", (player) => {
		if (!limits.allow(player, "getState")) {
			return undefined;
		}
		const [ok, result] = pcall(waitForState, player, DEFAULT_WAIT_SECONDS);
		return ok ? result : undefined;
	});

	Players.PlayerAdded.Connect((player) => {
		task.spawn(loadPlayer, player);
	});
	Players.PlayerRemoving.Connect(onPlayerRemoving);

	for (const player of Players.GetPlayers()) {
		task.spawn(loadPlayer, player);
	}
}
