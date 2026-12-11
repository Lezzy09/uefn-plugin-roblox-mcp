import { Timeline } from "./types";

/** A step this far in the past still plays at once; older ones are skipped (a cast seen very late). */
const LATE_GRACE = 0.35;

/**
 * Runs each step at its time in seconds from now. `timeline([[0, a], [0.4, b]])`.
 * `startAt` starts the timeline that far in, to join a cast another client started earlier: steps already
 * past play at once if they are recent, and are skipped if not.
 */
export function timeline(steps: ReadonlyArray<[number, () => void]>, startAt = 0): Timeline {
	let cancelled = false;
	const scheduled: Array<thread> = [];

	for (const step of steps) {
		const delaySec = step[0] - startAt;
		const fn = step[1];
		if (delaySec < -LATE_GRACE) {
			continue;
		}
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
