import { ReplicatedStorage, RunService } from "@rbxts/services";
import { AbilityId } from "./abilities";
import { PlayerState, Settings } from "./state";

export type BuyResult = { ok: true; state: PlayerState } | { ok: false; reason: "notEnough" | "max" | "tryAgain" };
export type NoticeKind = "info" | "success" | "error";

/** Server -> one client (or all clients via sendAll). */
export interface ServerEvents {
	stateChanged: (state: PlayerState) => void;
	notice: (kind: NoticeKind, text: string) => void;
	/** A coin this player picked up: where, and how much it gave. */
	coinCollected: (position: Vector3, amount: number) => void;
	/** Broadcast when any player uses an ability; every client draws the VFX. */
	abilityUsed: (caster: Player, id: AbilityId, origin: CFrame, aim: Vector3) => void;
}

/** Client -> server, no answer. The server checks every argument: a cheater can send anything. */
export interface ClientEvents {
	saveSettings: (settings: Settings) => void;
	useAbility: (id: string, aim: Vector3) => void;
}

/** Client asks, server answers. */
export interface ClientCalls {
	getState: () => PlayerState | undefined;
	buyUpgrade: (id: string) => BuyResult;
}

type Untrusted<Args extends unknown[]> = { [K in keyof Args]: unknown };

const FOLDER = "Remotes";

function remote(className: "RemoteEvent" | "RemoteFunction", name: string): Instance {
	if (!RunService.IsServer()) {
		return ReplicatedStorage.WaitForChild(FOLDER).WaitForChild(name);
	}
	let folder = ReplicatedStorage.FindFirstChild(FOLDER);
	if (!folder) {
		folder = new Instance("Folder");
		folder.Name = FOLDER;
		folder.Parent = ReplicatedStorage;
	}
	let found = folder.FindFirstChild(name);
	if (!found) {
		found = new Instance(className);
		found.Name = name;
		found.Parent = folder;
	}
	return found;
}

const event = (name: string) => remote("RemoteEvent", name) as RemoteEvent<Callback>;
const call = (name: string) => remote("RemoteFunction", name) as RemoteFunction<Callback>;

/** Use on the server only. */
export const serverNet = {
	/** Create every remote before the first player needs it. */
	start(): void {
		const events: Array<keyof ServerEvents | keyof ClientEvents> = [
			"stateChanged",
			"notice",
			"coinCollected",
			"abilityUsed",
			"saveSettings",
			"useAbility",
		];
		const calls: Array<keyof ClientCalls> = ["getState", "buyUpgrade"];
		events.forEach((name) => event(name));
		calls.forEach((name) => call(name));
	},
	send<K extends keyof ServerEvents>(player: Player, name: K, ...args: Parameters<ServerEvents[K]>): void {
		event(name).FireClient(player, ...(args as unknown[]));
	},
	sendAll<K extends keyof ServerEvents>(name: K, ...args: Parameters<ServerEvents[K]>): void {
		event(name).FireAllClients(...(args as unknown[]));
	},
	on<K extends keyof ClientEvents>(
		name: K,
		handler: (player: Player, ...args: Untrusted<Parameters<ClientEvents[K]>>) => void,
	): RBXScriptConnection {
		return event(name).OnServerEvent.Connect(handler as never);
	},
	answer<K extends keyof ClientCalls>(
		name: K,
		handler: (player: Player, ...args: Untrusted<Parameters<ClientCalls[K]>>) => ReturnType<ClientCalls[K]>,
	): void {
		call(name).OnServerInvoke = handler as never;
	},
};

/** Use on the client only. */
export const clientNet = {
	send<K extends keyof ClientEvents>(name: K, ...args: Parameters<ClientEvents[K]>): void {
		event(name).FireServer(...(args as unknown[]));
	},
	on<K extends keyof ServerEvents>(name: K, handler: ServerEvents[K]): RBXScriptConnection {
		return event(name).OnClientEvent.Connect(handler as never);
	},
	/** Yields. Throws when the server throws or the connection drops: use pcall. */
	ask<K extends keyof ClientCalls>(name: K, ...args: Parameters<ClientCalls[K]>): ReturnType<ClientCalls[K]> {
		return call(name).InvokeServer(...(args as unknown[])) as ReturnType<ClientCalls[K]>;
	},
};
