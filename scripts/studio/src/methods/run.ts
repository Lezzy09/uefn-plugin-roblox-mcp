import { expectOptionalNumber, expectString, fail, getContext } from "../context";
import { encodeValue } from "../values";
import { runInGame } from "./inGame";
import { compile } from "./loader";

const ChangeHistoryService = game.GetService("ChangeHistoryService");

const DEFAULT_TIMEOUT = 30;

interface RunOutputEntry {
	level: "output" | "warning";
	text: string;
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

		if (params["in_game"] === true) {
			return runInGame(code, timeout);
		}

		const runner = compile(code);

		const output: Array<RunOutputEntry> = [];
		const recordPrint = (packed: PackedTuple) => {
			output.push({ level: "output", text: formatPackedArgs(packed) });
		};
		const recordWarn = (packed: PackedTuple) => {
			output.push({ level: "warning", text: formatPackedArgs(packed) });
		};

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
			const packed = runner(recordPrint, recordWarn, pluginRef, (err: unknown) => {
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
