import { fail, getContext } from "../context";
import { encodeValue } from "../values";
import { compile } from "./loader";

const Players = game.GetService("Players");
const ServerScriptService = game.GetService("ServerScriptService");

/**
 * Run code inside the playing game instead of the plugin: a LocalScript in the player (client) or a Script
 * (server). Its require() returns the game's own modules, with their state, so it can start an attack or read
 * what the game holds. Its print, warn, error and returned values come back through a BindableEvent.
 */

const HEAD =
	'local __bridge = script:WaitForChild("DuckyBridge") ' +
	"local __realPrint, __realWarn = print, warn " +
	'local function print(...) __bridge:Fire("print", ...) __realPrint(...) end ' +
	'local function warn(...) __bridge:Fire("warn", ...) __realWarn(...) end ' +
	"local __result = table.pack(xpcall(function() ";
const TAIL =
	"\nend, function(e) return debug.traceback(tostring(e), 2) end)) " +
	'__bridge:Fire("done", __result.n, table.unpack(__result, 1, __result.n))';

interface RunOutputEntry {
	level: "output" | "warning";
	text: string;
}

function joined(args: ReadonlyArray<unknown>, from: number): string {
	const parts: Array<string> = [];
	for (let i = from; i < args.size(); i++) {
		parts.push(tostring(args[i]));
	}
	return parts.join(" ");
}

export function runInGame(code: string, timeout: number): unknown {
	const context = getContext();
	if (context === "edit") {
		fail("in_game runs inside a playtest: start one, then use context client or server.");
	}
	// Syntax errors are reported here, with the agent's line numbers, not lost in the game's log.
	compile(code);

	let holder: Instance;
	let gameScript: LuaSourceContainer;
	if (context === "client") {
		const player = Players.LocalPlayer;
		const scripts = player?.FindFirstChildOfClass("PlayerScripts");
		if (scripts === undefined) {
			fail("The player has no PlayerScripts yet; try again in a moment.");
		}
		holder = scripts;
		gameScript = new Instance("LocalScript");
	} else {
		holder = ServerScriptService;
		gameScript = new Instance("Script");
	}
	gameScript.Name = "DuckyInGameRun";
	(gameScript as unknown as { Source: string }).Source = HEAD + code + TAIL;
	const bridge = new Instance("BindableEvent");
	bridge.Name = "DuckyBridge";
	bridge.Parent = gameScript;

	const output: Array<RunOutputEntry> = [];
	const startClock = os.clock();
	const caller = coroutine.running();
	let finished = false;
	let result: Array<unknown> | undefined;
	const listening = bridge.Event.Connect((kind: unknown, ...args: Array<unknown>) => {
		if (kind === "print" || kind === "warn") {
			output.push({ level: kind === "print" ? "output" : "warning", text: joined(args, 0) });
			return;
		}
		if (kind === "done" && !finished) {
			finished = true;
			result = args;
			if (coroutine.status(caller) === "suspended") {
				task.spawn(caller);
			}
		}
	});
	const timer = task.delay(timeout, () => {
		if (!finished) {
			finished = true;
			if (coroutine.status(caller) === "suspended") {
				task.spawn(caller);
			}
		}
	});
	gameScript.Parent = holder;
	if (!finished) {
		coroutine.yield();
	}
	pcall(() => task.cancel(timer));
	listening.Disconnect();
	// The script stays until the playtest ends: destroying it would stop what it started (task.spawn, connections).

	if (result === undefined) {
		fail(`Execution timed out after ${timeout}s (what it started keeps running in the game).`);
	}
	// result = [n, ok, values...]
	const count = result[0] as number;
	if (result[1] !== true) {
		fail(tostring(result[2]));
	}
	const returned: Array<defined> = [];
	for (let i = 2; i <= count; i++) {
		returned.push(encodeValue(result[i]));
	}
	return { returned, output, seconds: os.clock() - startClock, in_game: true };
}
