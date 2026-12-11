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
	/**
	 * A cast the server accepted. `startedAt` is in server time (Workspace.GetServerTimeNow()): every client
	 * starts the attack that far in, so all players see the same frame. The caster ignores its own `castId`,
	 * already playing since the key press.
	 */
	abilityUsed: (caster: Player, id: AbilityId, origin: CFrame, aim: Vector3, startedAt: number, castId: number) => void;
	/**
	 * Stop this cast: refused by the server (sent to the caster only) or interrupted because the caster was
	 * hit or died (sent to everyone). Effects already shown fade out; nothing more is spawned.
	 */
	abilityCancelled: (caster: Player, castId: number, reason: "refused" | "interrupted") => void;
	/**
	 * Someone was hit. Every client shows the impact; the victim's own client pushes its character
	 * (it owns its physics) and stuns it. `knock` is the velocity in studs/s.
	 */
	hit: (victim: Model, attacker: Player, id: AbilityId, knock: Vector3, stun: number, ragdoll: boolean, hitStop: number, damage: number) => void;
	/**
	 * A hit met a guard: "blocked" (instead of `hit`; `push` is the small push back) or "broken" (followed by
	 * the `hit` itself).
	 */
	guarded: (victim: Model, attacker: Player, id: AbilityId, outcome: "blocked" | "broken", push: Vector3) => void;
}

/** Client -> server, no answer. The server checks every argument: a cheater can send anything. */
export interface ClientEvents {
	saveSettings: (settings: Settings) => void;
	/** `startedAt`: the caster's server time at the key press; the server clamps it to the last 0.3 s. */
	useAbility: (id: string, aim: Vector3, castId: number, startedAt: number) => void;
	/** Guard up or down. Refused while casting or stunned; the server's "Guarding" tag is the truth. */
	setGuard: (on: boolean) => void;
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
			"abilityCancelled",
			"hit",
			"guarded",
			"saveSettings",
			"useAbility",
			"setGuard",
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
