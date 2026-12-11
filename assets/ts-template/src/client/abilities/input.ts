import { UserInputService } from "@rbxts/services";
import { notifyAbilityUsed, triggerAbility } from "./actions";
import { holdGuard } from "../combat/guard";
import { punch } from "./combo";

export { AbilityButtons } from "./AbilityButtons";
export { notifyAbilityUsed, triggerAbility };

let inputConn: RBXScriptConnection | undefined;

function isGuardKey(input: InputObject): boolean {
	return input.KeyCode === Enum.KeyCode.F || input.KeyCode === Enum.KeyCode.ButtonL2;
}

export function startInput(): void {
	if (inputConn !== undefined) {
		return;
	}

	inputConn = UserInputService.InputBegan.Connect((input, gameProcessed) => {
		if (gameProcessed) {
			return;
		}
		if (isGuardKey(input)) {
			holdGuard(true);
		} else if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.KeyCode === Enum.KeyCode.ButtonR2) {
			punch();
		} else if (input.KeyCode === Enum.KeyCode.Q || input.KeyCode === Enum.KeyCode.ButtonX) {
			triggerAbility("thunder");
		} else if (input.KeyCode === Enum.KeyCode.E || input.KeyCode === Enum.KeyCode.ButtonR1) {
			triggerAbility("dragon");
		}
	});
	// Released even over a menu: a guard must never stick.
	UserInputService.InputEnded.Connect((input) => {
		if (isGuardKey(input)) {
			holdGuard(false);
		}
	});
	UserInputService.WindowFocusReleased.Connect(() => holdGuard(false));
}
