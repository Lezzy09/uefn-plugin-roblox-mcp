import React, { useEffect, useRef } from "@rbxts/react";
import { ContextActionService, GuiService, StarterGui } from "@rbxts/services";
import { getInputType } from "./useInputType";
import { useViewport } from "./useScale";

/** Returns Roblox's top-left GUI inset (top bar height). Updates on viewport change. */
export function useGuiInset(): Vector2 {
	useViewport();
	const [topLeft] = GuiService.GetGuiInset();
	return topLeft;
}

/** Roblox draws its player list and chat over the game's windows: put them away while one is open. */
const COVERING = [Enum.CoreGuiType.PlayerList, Enum.CoreGuiType.Chat];

function putCoreGuiAway(): () => void {
	const hidden = COVERING.filter((kind) => StarterGui.GetCoreGuiEnabled(kind));
	hidden.forEach((kind) => StarterGui.SetCoreGuiEnabled(kind, false));
	return () => hidden.forEach((kind) => StarterGui.SetCoreGuiEnabled(kind, true));
}

/**
 * Manages a modal window:
 * - hides the Roblox player list and chat
 * - traps selection inside `containerRef`
 * - focuses `initialFocusRef` when opened
 * - closes on Gamepad ButtonB
 * - restores prior `GuiService.SelectedObject` on close
 */
export function useGamepadModal(
	open: boolean,
	groupName: string,
	containerRef: React.RefObject<GuiObject>,
	initialFocusRef: React.RefObject<GuiObject>,
	onClose: () => void,
): void {
	const previousSelectionRef = useRef<GuiObject | undefined>(undefined);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (!open) {
			return;
		}

		const bringCoreGuiBack = putCoreGuiAway();
		previousSelectionRef.current = GuiService.SelectedObject;

		let groupAdded = false;
		const deferThread = task.defer(() => {
			const container = containerRef.current;
			if (container !== undefined) {
				pcall(() => {
					GuiService.AddSelectionParent(groupName, container);
					groupAdded = true;
				});
			}
			// Select first useful control when navigating with gamepad (or when a selection was active).
			const initial = initialFocusRef.current;
			if (initial !== undefined && (getInputType() === "gamepad" || previousSelectionRef.current !== undefined)) {
				GuiService.SelectedObject = initial;
			}
		});

		const actionName = `CloseModal_${groupName}`;
		ContextActionService.BindActionAtPriority(
			actionName,
			(_name, inputState) => {
				if (inputState === Enum.UserInputState.Begin) {
					onCloseRef.current();
					return Enum.ContextActionResult.Sink;
				}
				return Enum.ContextActionResult.Pass;
			},
			false,
			Enum.ContextActionPriority.High.Value + 50,
			Enum.KeyCode.ButtonB,
		);

		return () => {
			bringCoreGuiBack();
			pcall(() => task.cancel(deferThread));
			ContextActionService.UnbindAction(actionName);
			if (groupAdded) {
				pcall(() => {
					GuiService.RemoveSelectionGroup(groupName);
				});
			}
			const prev = previousSelectionRef.current;
			if (prev !== undefined && prev.IsDescendantOf(game)) {
				GuiService.SelectedObject = prev;
			} else if (GuiService.SelectedObject !== undefined) {
				const container = containerRef.current;
				if (container !== undefined && GuiService.SelectedObject.IsDescendantOf(container)) {
					GuiService.SelectedObject = undefined;
				}
			}
		};
	}, [open, groupName]);
}
