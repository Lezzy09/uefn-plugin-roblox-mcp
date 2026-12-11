import { UserInputService } from "@rbxts/services";
import { notifyAbilityUsed, triggerAbility } from "./actions";
import { punch } from "./combo";

export { AbilityButtons } from "./AbilityButtons";
export { notifyAbilityUsed, triggerAbility };

let inputConn: RBXScriptConnection | undefined;

export function startInput(): void {
	if (inputConn !== undefined) {
		return;
	}

	inputConn = UserInputService.InputBegan.Connect((input, gameProcessed) => {
		if (gameProcessed) {
			return;
		}
		if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.KeyCode === Enum.KeyCode.ButtonR2) {
			punch();
		} else if (input.KeyCode === Enum.KeyCode.Q || input.KeyCode === Enum.KeyCode.ButtonX) {
			triggerAbility("thunder");
		} else if (input.KeyCode === Enum.KeyCode.E || input.KeyCode === Enum.KeyCode.ButtonR1) {
			triggerAbility("dragon");
		}
	});
}
