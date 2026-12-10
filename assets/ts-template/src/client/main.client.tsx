import React from "@rbxts/react";
import { createRoot } from "@rbxts/react-roblox";
import { Players, UserInputService } from "@rbxts/services";
import { start as startAbilities } from "./abilities/main";
import { initCoinFx } from "./fx/motion";
import { initSfx, startMusic } from "./fx/sfx";
import { startStore, toggleScreen } from "./store";
import { initInputTracking } from "./ui/hooks/useInputType";
import { App } from "./ui/screens/App";
import { THEME } from "./ui/theme";

const player = Players.LocalPlayer;
const playerGui = player.WaitForChild("PlayerGui") as PlayerGui;

/** Custom high-contrast selection ring for gamepad navigation. */
function createSelectionRing(parent: Instance): Frame {
	const ring = new Instance("Frame");
	ring.Name = "GamepadSelectionRing";
	ring.BackgroundTransparency = 1;
	ring.Position = UDim2.fromOffset(-5, -5);
	ring.Size = new UDim2(1, 10, 1, 10);

	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, THEME.radii.lg);
	corner.Parent = ring;

	const stroke = new Instance("UIStroke");
	stroke.Color = THEME.colors.sun;
	stroke.Thickness = 4;
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	stroke.LineJoinMode = Enum.LineJoinMode.Round;
	stroke.Parent = ring;

	// Outer plum rim keeps the yellow ring legible against light panels.
	const outer = new Instance("Frame");
	outer.Name = "OuterContrast";
	outer.BackgroundTransparency = 1;
	outer.Position = UDim2.fromOffset(-3, -3);
	outer.Size = new UDim2(1, 6, 1, 6);
	outer.Parent = ring;

	const outerCorner = new Instance("UICorner");
	outerCorner.CornerRadius = new UDim(0, THEME.radii.lg + 2);
	outerCorner.Parent = outer;

	const outerStroke = new Instance("UIStroke");
	outerStroke.Color = THEME.colors.ink;
	outerStroke.Thickness = 2.5;
	outerStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	outerStroke.LineJoinMode = Enum.LineJoinMode.Round;
	outerStroke.Parent = outer;

	ring.Parent = parent;
	return ring;
}

const uiFolder = new Instance("Folder");
uiFolder.Name = "CoinRushUI";
uiFolder.Parent = playerGui;

playerGui.SelectionImageObject = createSelectionRing(uiFolder);

initInputTracking();
initSfx();
startMusic();
initCoinFx(playerGui);
startStore();
startAbilities();

// Global shortcuts: B (keyboard) and Y (gamepad) toggle Shop. E, Tab, and Escape are never bound.
UserInputService.InputBegan.Connect((input, gameProcessed) => {
	if (gameProcessed) {
		return;
	}
	if (input.KeyCode === Enum.KeyCode.B || input.KeyCode === Enum.KeyCode.ButtonY) {
		toggleScreen("shop");
	}
});

const root = createRoot(uiFolder);
root.render(<App />);
