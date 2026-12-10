import { fail } from "../context";

const LogService = game.GetService("LogService");

/** A chunk that takes its own print and warn, and returns `table.pack(xpcall(chunk))`. */
export type Runner = (printFn: Callback, warnFn: Callback, pluginRef: Plugin, onError: (err: unknown) => string) => PackedTuple;

const HEAD =
	"return function(__print, __warn, plugin, __onError) " +
	"local function __wrap(record, real) return function(...) record(table.pack(...)) return real(...) end end " +
	"local print, warn = __wrap(__print, print), __wrap(__warn, warn) " +
	"return table.pack(xpcall(function(...) ";
const TAIL = "\nend, __onError)) end";

const [loadstringWorks] = pcall(() => loadstring("return 1"));

/**
 * Compile `code`. Everything before it stays on its first line, so line numbers in errors are the
 * agent's own. During a playtest loadstring is off, so the chunk is required as a ModuleScript.
 */
export function compile(code: string): Runner {
	if (!loadstringWorks) {
		return compileAsModule(code);
	}
	// Alone first: its error text is the agent's own, without our wrapper in it.
	const [alone, aloneErr] = loadstring(code, "=ducky_run");
	const [wrapped, wrapErr] = loadstring(HEAD + code + TAIL, "=ducky_run");
	if (alone === undefined || wrapped === undefined) {
		fail(`Compile error: ${tostring(aloneErr ?? wrapErr)}`);
	}
	const [runner] = wrapped();
	return runner as Runner;
}

function compileAsModule(code: string): Runner {
	const module = new Instance("ModuleScript");
	module.Name = "ducky_run";
	(module as unknown as { Source: string }).Source = HEAD + code + TAIL;
	// require() hides a syntax error behind a general message; the real one goes to the log.
	let logged = "";
	const listening = LogService.MessageOut.Connect((text, kind) => {
		if (logged === "" && kind === Enum.MessageType.MessageError && string.find(text, "ducky_run:", 1, true)[0] !== undefined) {
			logged = text;
		}
	});
	const [ok, result] = pcall(() => require(module) as Runner);
	if (!ok) {
		task.wait(0.1);
	}
	listening.Disconnect();
	if (!ok) {
		fail(`Compile error: ${logged !== "" ? logged : tostring(result)}`);
	}
	return result;
}
