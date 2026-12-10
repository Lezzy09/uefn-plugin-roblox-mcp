import React, { useEffect, useRef } from "@rbxts/react";
import { GuiService } from "@rbxts/services";
import { setCoinTargetProvider } from "../../fx/motion";
import { toggleScreen, useStore } from "../../store";
import { Counter } from "../components/Counter";
import { IconButton } from "../components/IconButton";
import { Scaled } from "../components/Scaled";
import { useInputType } from "../hooks/useInputType";
import { THEME } from "../theme";

/**
 * Main HUD kept clear of the Roblox top bar, jump button, and mobile thumbstick:
 * - Coin counter: top centre, between the chat and the player list
 * - Shop & Settings buttons: left edge middle
 */
export function Hud() {
	const loaded = useStore((s) => s.loaded);
	const coins = useStore((s) => (s.player !== undefined ? s.player.coins : 0));
	const coinPulse = useStore((s) => s.coinPulse);
	const currentScreen = useStore((s) => s.openScreen);
	const inputType = useInputType();

	const coinRef = useRef<Frame>(undefined);

	useEffect(() => {
		setCoinTargetProvider(() => {
			const node = coinRef.current;
			if (node === undefined) {
				return undefined;
			}
			// CoinRushFX uses IgnoreGuiInset = true; add the top-bar inset to align coordinates.
			const [topLeftInset] = GuiService.GetGuiInset();
			const center = node.AbsolutePosition.add(node.AbsoluteSize.mul(0.5));
			return center.add(topLeftInset);
		});
		return () => {
			setCoinTargetProvider(() => undefined);
		};
	}, []);

	if (!loaded) {
		return undefined;
	}

	const shopHint = inputType === "mouse" ? "B" : inputType === "gamepad" ? "Y" : undefined;

	return (
		<screengui
			key="CoinRushHud"
			ResetOnSpawn={false}
			Enabled={currentScreen === undefined}
			ZIndexBehavior={Enum.ZIndexBehavior.Sibling}
			ScreenInsets={Enum.ScreenInsets.CoreUISafeInsets}
			DisplayOrder={THEME.layers.hud}
		>
			<Scaled>

				{/* Coin counter: top centre, between the chat and the player list */}
				<Counter
					value={coins}
					pulse={coinPulse}
					coinRef={coinRef}
					anchorPoint={new Vector2(0.5, 0)}
					position={new UDim2(0.5, 0, 0, 12)}
				/>

				{/* Shop & Settings buttons: left edge middle, clear of thumbstick & top bar */}
				<frame
					key="SideActions"
					AnchorPoint={new Vector2(0, 0.5)}
					Position={new UDim2(0, 14, 0.44, 0)}
					Size={UDim2.fromOffset(72, 160)}
					BackgroundTransparency={1}
				>
					<uilistlayout
						FillDirection={Enum.FillDirection.Vertical}
						HorizontalAlignment={Enum.HorizontalAlignment.Left}
						VerticalAlignment={Enum.VerticalAlignment.Center}
						Padding={new UDim(0, THEME.spacing.md)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>

					<IconButton
						icon="arrowUp"
						variant="primary"
						size={62}
						iconSize={28}
						hint={shopHint}
						active={currentScreen === "shop"}
						layoutOrder={1}
						onPress={() => toggleScreen("shop")}
					/>

					<IconButton
						icon="gear"
						variant="secondary"
						size={62}
						iconSize={28}
						active={currentScreen === "settings"}
						layoutOrder={2}
						onPress={() => toggleScreen("settings")}
					/>
				</frame>
			</Scaled>
		</screengui>
	);
}
