import { fail, getContext } from "../context";

const StudioTestService = game.GetService("StudioTestService");

/** Start Play (one player). The call that starts it lasts as long as the playtest, so it gets its own thread. */
export function handlePlayStart(): unknown {
	if (getContext() !== "edit") {
		fail("A playtest is started from the edit session.");
	}
	let failure: string | undefined;
	task.spawn(() => {
		const [ok, err] = pcall(() => StudioTestService.ExecutePlayModeAsync({}));
		if (!ok) {
			failure = tostring(err);
		}
	});
	// A refusal (a playtest is already running) comes back at once.
	task.wait(0.2);
	if (failure !== undefined) {
		fail(`Studio did not start the playtest: ${failure}`);
	}
	return { starting: true };
}

export function handlePlayStop(): unknown {
	if (getContext() !== "server") {
		fail("A playtest is stopped from its server session.");
	}
	// Deferred: ending the test closes this connection, and the reply has to leave first.
	task.delay(0.2, () => StudioTestService.EndTest("stopped by Ducky"));
	return { stopping: true };
}
