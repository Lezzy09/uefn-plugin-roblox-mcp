import { Players } from "@rbxts/services";
import { BASE_JUMP_HEIGHT, BASE_WALK_SPEED, findUpgrade } from "shared/config";
import { DEFAULT_STATE } from "shared/state";
import * as data from "./data";

interface PlayerCharacter {
	connection: RBXScriptConnection;
	speedLevel?: number;
	jumpLevel?: number;
}

const SPEED_PER_LEVEL = findUpgrade("speed")?.perLevel ?? 2;
const JUMP_PER_LEVEL = findUpgrade("jump")?.perLevel ?? 1.5;

const players = new Map<Player, PlayerCharacter>();

function applySpeed(humanoid: Humanoid, level: number): void {
	humanoid.WalkSpeed = BASE_WALK_SPEED + level * SPEED_PER_LEVEL;
}

function applyJump(humanoid: Humanoid, level: number): void {
	humanoid.UseJumpPower = false;
	humanoid.JumpHeight = BASE_JUMP_HEIGHT + level * JUMP_PER_LEVEL;
}

function applyOnSpawn(player: Player, character: Model): void {
	let humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		const waited = character.WaitForChild("Humanoid", 5);
		if (waited === undefined || !waited.IsA("Humanoid")) {
			return;
		}
		// Re-check after yield in case the character was replaced or the player left.
		if (!player.IsDescendantOf(Players) || player.Character !== character) {
			return;
		}
		humanoid = waited;
	}

	const record = players.get(player);
	if (record === undefined) {
		return;
	}

	const state = data.getState(player) ?? DEFAULT_STATE;
	applySpeed(humanoid, state.upgrades.speed);
	applyJump(humanoid, state.upgrades.jump);
	record.speedLevel = state.upgrades.speed;
	record.jumpLevel = state.upgrades.jump;
}

function setupPlayer(player: Player): void {
	if (players.has(player) || !player.IsDescendantOf(Players)) {
		return;
	}

	const connection = player.CharacterAdded.Connect((character) => {
		task.spawn(applyOnSpawn, player, character);
	});
	players.set(player, { connection });

	const existing = player.Character;
	if (existing !== undefined) {
		task.spawn(applyOnSpawn, player, existing);
	}
}

function cleanupPlayer(player: Player): void {
	const record = players.get(player);
	if (record !== undefined) {
		record.connection.Disconnect();
		players.delete(player);
	}
}

export function start(): void {
	data.onStateChanged((player, state) => {
		const record = players.get(player);
		const character = player.Character;
		if (record === undefined || character === undefined) {
			return;
		}
		const humanoid = character.FindFirstChildOfClass("Humanoid");
		if (humanoid === undefined || humanoid.Health <= 0) {
			return;
		}

		// Only update when the upgrade level changed so temporary speed/jump effects are preserved.
		if (record.speedLevel !== state.upgrades.speed) {
			applySpeed(humanoid, state.upgrades.speed);
			record.speedLevel = state.upgrades.speed;
		}
		if (record.jumpLevel !== state.upgrades.jump) {
			applyJump(humanoid, state.upgrades.jump);
			record.jumpLevel = state.upgrades.jump;
		}
	});

	Players.PlayerAdded.Connect(setupPlayer);
	Players.PlayerRemoving.Connect(cleanupPlayer);

	for (const player of Players.GetPlayers()) {
		setupPlayer(player);
	}
}
