import { useEffect, useState } from "@rbxts/react";
import { UserInputService } from "@rbxts/services";
import { setTouchInputMode } from "../../fx/sfx";

export type InputKind = "mouse" | "touch" | "gamepad";

function classifyInput(inputType: Enum.UserInputType): InputKind | undefined {
	if (inputType === Enum.UserInputType.Touch) {
		return "touch";
	}
	if (
		inputType === Enum.UserInputType.Gamepad1 ||
		inputType === Enum.UserInputType.Gamepad2 ||
		inputType === Enum.UserInputType.Gamepad3 ||
		inputType === Enum.UserInputType.Gamepad4 ||
		inputType === Enum.UserInputType.Gamepad5 ||
		inputType === Enum.UserInputType.Gamepad6 ||
		inputType === Enum.UserInputType.Gamepad7 ||
		inputType === Enum.UserInputType.Gamepad8
	) {
		return "gamepad";
	}
	if (
		inputType === Enum.UserInputType.Keyboard ||
		inputType === Enum.UserInputType.MouseButton1 ||
		inputType === Enum.UserInputType.MouseButton2 ||
		inputType === Enum.UserInputType.MouseButton3 ||
		inputType === Enum.UserInputType.MouseMovement ||
		inputType === Enum.UserInputType.MouseWheel
	) {
		return "mouse";
	}
	return undefined;
}

function detectInitialInput(): InputKind {
	const fromLast = classifyInput(UserInputService.GetLastInputType());
	if (fromLast !== undefined) {
		return fromLast;
	}
	if (UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled) {
		return "touch";
	}
	if (UserInputService.GamepadEnabled && !UserInputService.KeyboardEnabled) {
		return "gamepad";
	}
	return "mouse";
}

let currentInput: InputKind = detectInitialInput();
setTouchInputMode(currentInput === "touch");

const inputListeners = new Set<(kind: InputKind) => void>();
let inputConn: RBXScriptConnection | undefined;

export function initInputTracking(): void {
	if (inputConn !== undefined) {
		return;
	}
	setTouchInputMode(currentInput === "touch");
	inputConn = UserInputService.LastInputTypeChanged.Connect((lastType) => {
		const nextKind = classifyInput(lastType);
		if (nextKind !== undefined && nextKind !== currentInput) {
			currentInput = nextKind;
			setTouchInputMode(nextKind === "touch");
			inputListeners.forEach((listener) => listener(nextKind));
		}
	});
}

export function getInputType(): InputKind {
	return currentInput;
}

/** Tracks whether the player is using mouse+keyboard, touch, or gamepad. */
export function useInputType(): InputKind {
	const [kind, setKind] = useState<InputKind>(() => currentInput);

	useEffect(() => {
		initInputTracking();
		setKind(currentInput);
		const listener = (nextKind: InputKind) => setKind(nextKind);
		inputListeners.add(listener);
		return () => {
			inputListeners.delete(listener);
		};
	}, []);

	return kind;
}
