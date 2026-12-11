import { expectOptionalInteger, fail, getContext } from "../context";

const StudioTestService = game.GetService("StudioTestService");

/** Most players Studio can simulate in one test. */
const MAX_PLAYERS = 8;

/**
 * Start Play: one player in this window, or `players` (2-8) real players, each a client window of its own with
 * the server in another. The call that starts it lasts as long as the playtest, so it gets its own thread.
 */
export function handlePlayStart(params: Record<string, unknown>): unknown {
	if (getContext() !== "edit") {
		fail("A playtest is started from the edit session.");
	}
	const players = expectOptionalInteger(params.players, "players", 1, 1, MAX_PLAYERS);
	let failure: string | undefined;
	task.spawn(() => {
		const [ok, err] = pcall(() =>
			players > 1
				? StudioTestService.ExecuteMultiplayerTestAsync(players, {})
				: StudioTestService.ExecutePlayModeAsync({}),
		);
		if (!ok) {
			failure = tostring(err);
		}
	});
	// A refusal (a playtest is already running) comes back at once.
	task.wait(0.2);
	if (failure !== undefined) {
		fail(`Studio did not start the playtest: ${failure}`);
	}
	return { starting: true, players };
}

export function handlePlayStop(): unknown {
	if (getContext() !== "server") {
		fail("A playtest is stopped from its server session.");
	}
	// Deferred: ending the test closes this connection, and the reply has to leave first.
	task.delay(0.2, () => StudioTestService.EndTest("stopped by Ducky"));
	return { stopping: true };
}
