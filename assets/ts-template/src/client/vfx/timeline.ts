import { Timeline } from "./types";

/** Runs each step at its time in seconds from now. `timeline([[0, a], [0.4, b]])`. */
export function timeline(steps: ReadonlyArray<[number, () => void]>): Timeline {
	let cancelled = false;
	const scheduled: Array<thread> = [];

	for (const step of steps) {
		const delaySec = step[0];
		const fn = step[1];
		if (delaySec <= 0) {
			task.spawn(() => {
				if (!cancelled) {
					fn();
				}
			});
		} else {
			const th = task.delay(delaySec, () => {
				if (!cancelled) {
					fn();
				}
			});
			scheduled.push(th);
		}
	}

	return {
		cancel(): void {
			if (cancelled) {
				return;
			}
			cancelled = true;
			const current = coroutine.running();
			for (const th of scheduled) {
				if (th !== current) {
					pcall(() => {
						task.cancel(th);
					});
				}
			}
			scheduled.clear();
		},
	};
}
