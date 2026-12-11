import { COMBO, COMBO_WINDOW, ComboId } from "shared/abilities";
import { isLocked } from "../combat/lock";
import { triggerAbility } from "./actions";

/**
 * The punch combo on one button: each press within COMBO_WINDOW of the last punch plays the next step, after the
 * last step it starts again (once the finisher's rest is over). A press made while the previous punch still
 * holds the body is kept for BUFFER seconds and fires the moment it can, so fast clicking never loses a punch.
 */

const BUFFER = 0.3;
const RETRY = 0.03;

let step = 0;
let lastPunchAt = -math.huge;
let bufferedUntil = 0;
let retrying = false;

function nextStep(now: number): ComboId {
	const continues = now - lastPunchAt <= COMBO_WINDOW && step < COMBO.size();
	return COMBO[continues ? step : 0];
}

function tryPunch(): boolean {
	const now = os.clock();
	const id = nextStep(now);
	if (!triggerAbility(id)) {
		return false;
	}
	step = COMBO.indexOf(id) + 1;
	lastPunchAt = now;
	return true;
}

function retryBuffered(): void {
	if (retrying) {
		return;
	}
	retrying = true;
	task.spawn(() => {
		while (os.clock() < bufferedUntil) {
			task.wait(RETRY);
			if (!isLocked() && tryPunch()) {
				bufferedUntil = 0;
				break;
			}
		}
		retrying = false;
	});
}

/** The punch button was pressed. */
export function punch(): void {
	if (tryPunch()) {
		return;
	}
	if (isLocked()) {
		bufferedUntil = os.clock() + BUFFER;
		retryBuffered();
	}
}

/** The server refused a punch: the next press starts the combo again. */
export function resetCombo(): void {
	step = 0;
	lastPunchAt = -math.huge;
	bufferedUntil = 0;
}
