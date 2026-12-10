import { useEffect, useRef, useState } from "@rbxts/react";
import { findUpgrade, UpgradeId } from "shared/config";
import { BuyResult, clientNet, NoticeKind } from "shared/net";
import { DEFAULT_STATE, PlayerState, Settings } from "shared/state";
import { TEXT } from "shared/text";
import { setMotionPreference, triggerCoinFx } from "./fx/motion";
import { playSfx, setAudioSettings } from "./fx/sfx";
import { THEME } from "./ui/theme";

export type ScreenId = "shop" | "settings";

export interface ToastItem {
	readonly id: number;
	readonly kind: NoticeKind;
	readonly text: string;
}

export interface StoreState {
	readonly player: PlayerState | undefined;
	readonly loaded: boolean;
	readonly loadSlow: boolean;
	readonly openScreen: ScreenId | undefined;
	readonly toasts: ReadonlyArray<ToastItem>;
	readonly busyUpgrades: Readonly<Record<UpgradeId, boolean>>;
	readonly coinPulse: number;
}

const MAX_TOASTS = 3;

let state: StoreState = {
	player: undefined,
	loaded: false,
	loadSlow: false,
	openScreen: undefined,
	toasts: [],
	busyUpgrades: { speed: false, jump: false, value: false },
	coinPulse: 0,
};

let started = false;
let welcomed = false;
let nextToastId = 1;
const toastTimers = new Map<number, thread>();

let settingsDirty = false;
let settingsSaveThread: thread | undefined;

const listeners = new Set<() => void>();

function emit(): void {
	listeners.forEach((listener) => listener());
}

function updateState(updater: (prev: StoreState) => StoreState): void {
	state = updater(state);
	emit();
}

function applyLocalSettingsSideEffects(settings: Settings): void {
	setAudioSettings(settings.music, settings.effects);
	setMotionPreference(settings.motion);
}

function applyServerState(incoming: PlayerState): void {
	const firstLoad = !state.loaded;
	// Keep unsaved local slider edits until the debounce flushes to the server.
	const effectiveSettings =
		settingsDirty && state.player !== undefined ? state.player.settings : incoming.settings;

	const nextPlayer: PlayerState = { ...incoming, settings: effectiveSettings };

	applyLocalSettingsSideEffects(nextPlayer.settings);
	updateState((prev) => ({
		...prev,
		player: nextPlayer,
		loaded: true,
		loadSlow: false,
	}));

	if (firstLoad && !welcomed) {
		welcomed = true;
		pushToast("info", TEXT.welcome);
	}
}

export function getStoreState(): StoreState {
	return state;
}

export function subscribeStore(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Subscribe to a derived slice; re-renders only when the selected value changes. */
export function useStore<T>(selector: (s: StoreState) => T, equals?: (a: T, b: T) => boolean): T {
	const selectorRef = useRef(selector);
	selectorRef.current = selector;

	const equalsRef = useRef(equals);
	equalsRef.current = equals;

	const [selected, setSelected] = useState<T>(() => selector(state));
	const selectedRef = useRef(selected);
	selectedRef.current = selected;

	useEffect(() => {
		const checkForUpdate = () => {
			const nextValue = selectorRef.current(state);
			const isSame =
				equalsRef.current !== undefined
					? equalsRef.current(selectedRef.current, nextValue)
					: selectedRef.current === nextValue;
			if (!isSame) {
				selectedRef.current = nextValue;
				setSelected(nextValue);
			}
		};

		// Catch updates that happened between render and effect subscription.
		checkForUpdate();
		return subscribeStore(checkForUpdate);
	}, []);

	return selected;
}

function removeToastById(id: number): void {
	toastTimers.delete(id);
	const remaining = state.toasts.filter((t) => t.id !== id);
	if (remaining.size() !== state.toasts.size()) {
		updateState((prev) => ({ ...prev, toasts: remaining }));
	}
}

function scheduleToastRemoval(id: number): void {
	const existing = toastTimers.get(id);
	if (existing !== undefined) {
		task.cancel(existing);
	}
	const timer = task.delay(THEME.durations.toast, () => {
		removeToastById(id);
	});
	toastTimers.set(id, timer);
}

export function pushToast(kind: NoticeKind, text: string): void {
	if (text === "") {
		return;
	}

	// Identical text refreshes its timer and moves to the bottom instead of stacking.
	const duplicate = state.toasts.find((t) => t.text === text);
	if (duplicate !== undefined) {
		const others = state.toasts.filter((t) => t.id !== duplicate.id);
		const refreshed: ToastItem = { id: duplicate.id, kind, text };
		others.push(refreshed);
		updateState((prev) => ({ ...prev, toasts: others }));
		scheduleToastRemoval(duplicate.id);
		return;
	}

	const id = nextToastId;
	nextToastId += 1;

	const nextToasts = [...state.toasts, { id, kind, text }];
	while (nextToasts.size() > MAX_TOASTS) {
		const dropped = nextToasts.shift();
		if (dropped !== undefined) {
			const droppedTimer = toastTimers.get(dropped.id);
			if (droppedTimer !== undefined) {
				task.cancel(droppedTimer);
				toastTimers.delete(dropped.id);
			}
		}
	}

	updateState((prev) => ({ ...prev, toasts: nextToasts }));
	scheduleToastRemoval(id);
}

export function openScreen(screen: ScreenId): void {
	if (!state.loaded) {
		return;
	}
	if (state.openScreen === screen) {
		return;
	}
	if (state.openScreen === "settings") {
		flushSettings();
	}
	updateState((prev) => ({ ...prev, openScreen: screen }));
	playSfx("openWindow");
}

export function closeScreen(): void {
	if (state.openScreen === undefined) {
		return;
	}
	if (state.openScreen === "settings") {
		flushSettings();
	}
	updateState((prev) => ({ ...prev, openScreen: undefined }));
	playSfx("closeWindow");
}

export function toggleScreen(screen: ScreenId): void {
	if (state.openScreen === screen) {
		closeScreen();
	} else {
		openScreen(screen);
	}
}

export function flushSettings(): void {
	if (settingsSaveThread !== undefined) {
		task.cancel(settingsSaveThread);
		settingsSaveThread = undefined;
	}
	if (!settingsDirty || state.player === undefined) {
		return;
	}
	settingsDirty = false;
	const snapshot: Settings = {
		music: state.player.settings.music,
		effects: state.player.settings.effects,
		motion: state.player.settings.motion,
	};
	pcall(() => {
		clientNet.send("saveSettings", snapshot);
	});
}

export function updateSettings(patch: Partial<Settings>): void {
	const basePlayer = state.player !== undefined ? state.player : DEFAULT_STATE;
	const nextSettings: Settings = {
		music: patch.music !== undefined ? math.clamp(patch.music, 0, 1) : basePlayer.settings.music,
		effects: patch.effects !== undefined ? math.clamp(patch.effects, 0, 1) : basePlayer.settings.effects,
		motion: patch.motion !== undefined ? patch.motion : basePlayer.settings.motion,
	};

	applyLocalSettingsSideEffects(nextSettings);
	updateState((prev) => ({
		...prev,
		player: {
			...basePlayer,
			settings: nextSettings,
		},
	}));

	settingsDirty = true;
	if (settingsSaveThread !== undefined) {
		task.cancel(settingsSaveThread);
	}
	settingsSaveThread = task.delay(THEME.durations.settingsDebounce, () => {
		settingsSaveThread = undefined;
		flushSettings();
	});
}

export function bumpCoinCounter(): void {
	updateState((prev) => ({ ...prev, coinPulse: prev.coinPulse + 1 }));
}

export function buyUpgrade(id: UpgradeId): BuyResult {
	if (state.busyUpgrades[id]) {
		return { ok: false, reason: "tryAgain" };
	}

	updateState((prev) => ({
		...prev,
		busyUpgrades: { ...prev.busyUpgrades, [id]: true },
	}));

	const [callOk, response] = pcall(() => clientNet.ask("buyUpgrade", id));

	updateState((prev) => ({
		...prev,
		busyUpgrades: { ...prev.busyUpgrades, [id]: false },
	}));

	if (!callOk || response === undefined) {
		playSfx("error");
		pushToast("error", TEXT.tryAgain);
		return { ok: false, reason: "tryAgain" };
	}

	if (response.ok) {
		applyServerState(response.state);
		const def = findUpgrade(id);
		const level = response.state.upgrades[id];
		if (def !== undefined && level >= def.maxLevel) {
			playSfx("levelMax");
		} else {
			playSfx("purchase");
		}
		pushToast("success", TEXT.bought);
		return response;
	}

	playSfx("error");
	if (response.reason === "notEnough") {
		pushToast("error", TEXT.notEnough);
	} else if (response.reason === "tryAgain") {
		pushToast("error", TEXT.tryAgain);
	}
	return response;
}

export function startStore(): void {
	if (started) {
		return;
	}
	started = true;

	applyLocalSettingsSideEffects(DEFAULT_STATE.settings);

	clientNet.on("stateChanged", (incoming) => {
		applyServerState(incoming);
	});

	clientNet.on("notice", (kind, text) => {
		pushToast(kind, text);
		if (kind === "error") {
			playSfx("error");
		} else {
			playSfx("notification");
		}
	});

	clientNet.on("coinCollected", (position, amount) => {
		triggerCoinFx(position, amount, () => {
			bumpCoinCounter();
		});
	});

	// Keep retrying getState until the first state arrives; never trap the player.
	task.spawn(() => {
		const startedAt = os.clock();
		let delaySeconds = 0.6;
		while (!state.loaded) {
			const [ok, result] = pcall(() => clientNet.ask("getState"));
			if (ok && result !== undefined) {
				applyServerState(result);
				break;
			}
			if (!state.loadSlow && os.clock() - startedAt >= THEME.durations.loadSlowTimeout) {
				updateState((prev) => ({ ...prev, loadSlow: true }));
			}
			task.wait(delaySeconds);
			delaySeconds = math.min(delaySeconds + 0.35, 2);
		}
	});
}
