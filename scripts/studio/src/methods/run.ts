import { expectOptionalNumber, expectString, fail, getContext } from "../context";
import { encodeValue } from "../values";

const ChangeHistoryService = game.GetService("ChangeHistoryService");

const DEFAULT_TIMEOUT = 30;

interface RunOutputEntry {
	level: "output" | "warning";
	text: string;
}

interface NativeRunHelpers {
	wrap: (
		record: (packed: PackedTuple) => void,
		real: (...args: Array<unknown>) => void,
	) => (...args: Array<unknown>) => void;
	xpcallPack: (fn: LoadedChunk, errHandler: (err: unknown) => string) => PackedTuple;
}

// Built with loadstring so varargs and multi-returns preserve nil holes and trailing nils natively.
const NATIVE_HELPERS_CHUNK =
	"return {\n" +
	"\twrap = function(record, real)\n" +
	"\t\treturn function(...)\n" +
	"\t\t\tlocal packed = table.pack(...)\n" +
	"\t\t\trecord(packed)\n" +
	"\t\t\treturn real(...)\n" +
	"\t\tend\n" +
	"\tend,\n" +
	"\txpcallPack = function(fn, errHandler)\n" +
	"\t\treturn table.pack(xpcall(fn, errHandler))\n" +
	"\tend,\n" +
	"}";

let cachedHelpers: NativeRunHelpers | undefined;
let helpersInitialized = false;

function getNativeHelpers(): NativeRunHelpers | undefined {
	if (!helpersInitialized) {
		helpersInitialized = true;
		const [loader] = loadstring(NATIVE_HELPERS_CHUNK, "=ducky_run_helpers");
		if (loader !== undefined) {
			const [ok, result] = pcall(() => loader());
			if (ok && typeIs(result, "table")) {
				cachedHelpers = result as NativeRunHelpers;
			}
		}
	}
	return cachedHelpers;
}

function wrapOutputFn(
	record: (packed: PackedTuple) => void,
	real: (...args: Array<unknown>) => void,
): (...args: Array<unknown>) => void {
	const helpers = getNativeHelpers();
	if (helpers !== undefined) {
		return helpers.wrap(record, real);
	}
	return (...args: Array<unknown>) => {
		const packed = table.pack(...args);
		record(packed);
		real(...args);
	};
}

function callPacked(fn: LoadedChunk, errHandler: (err: unknown) => string): PackedTuple {
	const helpers = getNativeHelpers();
	if (helpers !== undefined) {
		return helpers.xpcallPack(fn, errHandler);
	}
	return table.pack(...xpcall(fn, errHandler));
}

function formatPackedArgs(packed: PackedTuple): string {
	if (packed.n === 0) {
		return "";
	}
	const parts: Array<string> = [];
	for (let i = 1; i <= packed.n; i++) {
		parts.push(tostring(packed[i]));
	}
	return parts.join(" ");
}

export function createRunHandler(pluginRef: Plugin) {
	return (params: Record<string, unknown>): unknown => {
		const code = expectString(params["code"], "code");
		const rawTimeout = expectOptionalNumber(params["timeout"], "timeout");
		const timeout = rawTimeout !== undefined ? rawTimeout : DEFAULT_TIMEOUT;
		if (timeout <= 0) {
			fail(`Expected "timeout" to be greater than 0, got ${timeout}.`);
		}

		const [fn, compileErr] = loadstring(code, "=ducky_run");
		if (fn === undefined) {
			fail(`Compile error: ${tostring(compileErr)}`);
		}

		const output: Array<RunOutputEntry> = [];
		const capturedPrint = wrapOutputFn((packed) => {
			output.push({ level: "output", text: formatPackedArgs(packed) });
		}, print);
		const capturedWarn = wrapOutputFn((packed) => {
			output.push({ level: "warning", text: formatPackedArgs(packed) });
		}, warn);

		const baseEnv = getfenv(fn);
		const env: Record<string, unknown> = {
			print: capturedPrint,
			warn: capturedWarn,
		};
		if (baseEnv["plugin"] === undefined) {
			env["plugin"] = pluginRef;
		}
		setmetatable(env, {
			__index: (_self, key) => {
				if (key !== undefined) {
					return baseEnv[key as string];
				}
				return undefined;
			},
		});
		setfenv(fn, env);

		const inEdit = getContext() === "edit";
		let recording: string | undefined;
		if (inEdit) {
			recording = ChangeHistoryService.TryBeginRecording("DuckyRun", "Ducky run");
			if (recording === undefined) {
				fail("Studio is busy with another change; try again");
			}
		}

		const startClock = os.clock();
		const caller = coroutine.running();
		let finished = false;
		let runOk = false;
		let runError = "";
		let returnedPack: PackedTuple | undefined;

		let workerThread: thread | undefined;
		let timerThread: thread | undefined;

		workerThread = task.spawn(() => {
			const packed = callPacked(fn, (err: unknown) => {
				const errStr = tostring(err);
				if (string.find(errStr, "ducky_run:", 1, true)[0] !== undefined) {
					return errStr;
				}
				return debug.traceback(errStr, 2);
			});
			if (finished) {
				return;
			}
			finished = true;
			if (timerThread !== undefined) {
				const t = timerThread;
				timerThread = undefined;
				pcall(() => task.cancel(t));
			}
			if (packed[1] === true) {
				runOk = true;
				returnedPack = packed;
			} else {
				runOk = false;
				runError = tostring(packed[2]);
			}
			if (coroutine.status(caller) === "suspended") {
				task.spawn(caller);
			}
		});

		if (!finished) {
			timerThread = task.delay(timeout, () => {
				if (finished) {
					return;
				}
				finished = true;
				if (workerThread !== undefined) {
					const w = workerThread;
					workerThread = undefined;
					pcall(() => task.cancel(w));
				}
				runOk = false;
				runError = `Execution timed out after ${timeout}s.`;
				if (coroutine.status(caller) === "suspended") {
					task.spawn(caller);
				}
			});
			coroutine.yield();
		}

		// Commit even on error/timeout so the user can undo any partial changes made before failure.
		if (recording !== undefined) {
			const id = recording;
			recording = undefined;
			pcall(() => ChangeHistoryService.FinishRecording(id, Enum.FinishRecordingOperation.Commit));
		}

		if (!runOk) {
			fail(runError);
		}

		// Encoded only now: a value whose __tostring throws must not leave the recording open.
		const returnedValues: Array<defined> = [];
		if (returnedPack !== undefined) {
			for (let i = 2; i <= returnedPack.n; i++) {
				returnedValues.push(encodeValue(returnedPack[i]));
			}
		}

		return {
			returned: returnedValues,
			output,
			seconds: os.clock() - startClock,
		};
	};
}
