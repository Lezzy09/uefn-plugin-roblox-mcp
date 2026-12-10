import { Players } from "@rbxts/services";
import { DEFAULT_STATE } from "shared/state";
import { TEXT } from "shared/text";
import * as data from "./data";

const coinValues = new Map<Player, IntValue>();

function setupPlayer(player: Player): void {
	if (coinValues.has(player) || !player.IsDescendantOf(Players)) {
		return;
	}

	const existingFolder = player.FindFirstChild("leaderstats");
	let folder: Folder;
	if (existingFolder !== undefined && existingFolder.IsA("Folder")) {
		folder = existingFolder;
	} else {
		folder = new Instance("Folder");
		folder.Name = "leaderstats";
		folder.Parent = player;
	}

	const existingValue = folder.FindFirstChild(TEXT.coins);
	let coinsValue: IntValue;
	if (existingValue !== undefined && existingValue.IsA("IntValue")) {
		coinsValue = existingValue;
	} else {
		coinsValue = new Instance("IntValue");
		coinsValue.Name = TEXT.coins;
		coinsValue.Parent = folder;
	}

	const state = data.getState(player);
	coinsValue.Value = state !== undefined ? math.floor(state.coins) : DEFAULT_STATE.coins;
	coinValues.set(player, coinsValue);
}

function cleanupPlayer(player: Player): void {
	coinValues.delete(player);
}

export function start(): void {
	data.onStateChanged((player, state) => {
		const value = coinValues.get(player);
		if (value !== undefined) {
			value.Value = math.floor(state.coins);
		}
	});

	Players.PlayerAdded.Connect(setupPlayer);
	Players.PlayerRemoving.Connect(cleanupPlayer);

	for (const player of Players.GetPlayers()) {
		setupPlayer(player);
	}
}
