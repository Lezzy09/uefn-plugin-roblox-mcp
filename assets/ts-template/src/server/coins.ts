import { CollectionService, Players, Workspace } from "@rbxts/services";
import { COINS, findUpgrade } from "shared/config";
import { serverNet } from "shared/net";
import * as coinSpots from "./coinSpots";
import * as data from "./data";
import * as economy from "./economy";

const COIN_TAG = "Coin";
const COIN_SIZE = new Vector3(0.4, 2.2, 2.2);
const COIN_HOVER_OFFSET = COIN_SIZE.Y * 0.5 + 0.2;
const COIN_COLOR = Color3.fromRGB(255, 200, 40);
const MAX_COLLECT_DISTANCE = 14;
const VALUE_PER_LEVEL = findUpgrade("value")?.perLevel ?? 1;

const rng = new Random();
const activeCoins = new Set<Part>();

let coinsFolder: Folder | undefined;
let pendingRespawns = 0;

function getCoinsFolder(): Folder {
	if (coinsFolder !== undefined && coinsFolder.Parent === Workspace) return coinsFolder;
	const existing = Workspace.FindFirstChild("Coins");
	if (existing !== undefined && existing.IsA("Folder")) {
		coinsFolder = existing;
		return existing;
	}
	const folder = new Instance("Folder");
	folder.Name = "Coins";
	folder.Parent = Workspace;
	coinsFolder = folder;
	return folder;
}

function getCharacterFromHit(hit: BasePart): { player: Player; character: Model } | undefined {
	let current = hit.Parent;
	while (current !== undefined && current !== Workspace) {
		if (current.IsA("Model")) {
			const player = Players.GetPlayerFromCharacter(current);
			if (player !== undefined) return { player, character: current };
		}
		current = current.Parent;
	}
	return undefined;
}

function onCoinTouched(coin: Part, hit: BasePart): void {
	if (!activeCoins.has(coin) || !coin.IsDescendantOf(Workspace)) return;
	const found = getCharacterFromHit(hit);
	if (found === undefined) return;

	const { player, character } = found;
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0 || humanoid.GetState() === Enum.HumanoidStateType.Dead) return;

	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (rootPart === undefined || !rootPart.IsA("BasePart")) return;

	const coinPosition = coin.Position;
	if (rootPart.Position.sub(coinPosition).Magnitude > MAX_COLLECT_DISTANCE) return;

	const state = data.getState(player);
	if (state === undefined) return;

	// Remove synchronously before awarding so simultaneous touches cannot double-count.
	activeCoins.delete(coin);
	coin.Destroy();

	const amount = COINS.baseValue + state.upgrades.value * VALUE_PER_LEVEL;
	if (economy.addCoins(player, amount)) {
		serverNet.send(player, "coinCollected", coinPosition, amount);
	}
	pendingRespawns += 1;
	task.delay(COINS.respawnSeconds, () => {
		pendingRespawns -= 1;
		fillCoins();
	});
}

function spawnOneCoin(): boolean {
	const folder = getCoinsFolder();
	const occupied: Array<Vector3> = [];
	activeCoins.forEach((coin) => occupied.push(coin.Position));
	const position = coinSpots.findSpot(occupied, folder, COIN_HOVER_OFFSET);
	if (position === undefined) return false;

	const coin = new Instance("Part");
	coin.Name = COIN_TAG;
	coin.Shape = Enum.PartType.Cylinder;
	coin.Size = COIN_SIZE;
	coin.Color = COIN_COLOR;
	coin.Material = Enum.Material.Metal;
	coin.Anchored = true;
	coin.CanCollide = false;
	coin.CanQuery = false;
	coin.CanTouch = true;
	coin.CastShadow = false;
	coin.CFrame = new CFrame(position);
	// Client-side visuals can animate spin/bob using this phase with zero server frame cost.
	coin.SetAttribute("SpinPhase", rng.NextNumber(0, math.pi * 2));
	CollectionService.AddTag(coin, COIN_TAG);

	coin.Touched.Connect((hit) => onCoinTouched(coin, hit));
	activeCoins.add(coin);
	coin.Parent = folder;
	return true;
}

function fillCoins(): void {
	activeCoins.forEach((coin) => {
		if (!coin.IsDescendantOf(Workspace)) activeCoins.delete(coin);
	});
	while (activeCoins.size() + pendingRespawns < COINS.onMap) {
		if (!spawnOneCoin()) return;
	}
}

export function start(): void {
	getCoinsFolder();
	coinSpots.start(fillCoins);
	fillCoins();

	// Periodically replaces coins deleted by other scripts or retries if spots were full.
	task.spawn(() => {
		while (true) {
			task.wait(COINS.respawnSeconds);
			fillCoins();
		}
	});
}
