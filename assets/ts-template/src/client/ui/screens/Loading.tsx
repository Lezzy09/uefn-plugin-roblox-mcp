import React, { useBinding, useEffect } from "@rbxts/react";
import { RunService } from "@rbxts/services";
import { TEXT } from "shared/text";
import { isReducedMotion } from "../../fx/motion";
import { useStore } from "../../store";
import { Icon } from "../components/Icon";
import { Scaled } from "../components/Scaled";
import { Text } from "../components/Text";
import { THEME } from "../theme";

/** Full-screen loading view shown until the first server state arrives. */
export function Loading() {
	const loaded = useStore((s) => s.loaded);
	const loadSlow = useStore((s) => s.loadSlow);
	const [bob, setBob] = useBinding(0);

	useEffect(() => {
		if (loaded) {
			return;
		}
		let elapsed = 0;
		const conn = RunService.RenderStepped.Connect((dt) => {
			if (isReducedMotion()) {
				setBob(0);
				return;
			}
			elapsed += math.min(dt, 0.05);
			setBob(math.sin(elapsed * 5) * 10);
		});
		return () => {
			conn.Disconnect();
		};
	}, [loaded]);

	if (loaded) {
		return undefined;
	}

	return (
		<screengui
			key="CoinRushLoading"
			ResetOnSpawn={false}
			ZIndexBehavior={Enum.ZIndexBehavior.Sibling}
			ScreenInsets={Enum.ScreenInsets.None}
			DisplayOrder={THEME.layers.loading}
		>
			<frame
				Active={true}
				Size={UDim2.fromScale(1, 1)}
				BackgroundColor3={THEME.colors.panel}
				BorderSizePixel={0}
			>
				<Scaled>

				<frame
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromOffset(420, 260)}
					BackgroundTransparency={1}
				>
					<uilistlayout
						FillDirection={Enum.FillDirection.Vertical}
						HorizontalAlignment={Enum.HorizontalAlignment.Center}
						VerticalAlignment={Enum.VerticalAlignment.Center}
						Padding={new UDim(0, THEME.spacing.lg)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>

					{/* Bouncing coin */}
					<frame
						LayoutOrder={1}
						Size={UDim2.fromOffset(80, 92)}
						BackgroundTransparency={1}
					>
						<frame
							AnchorPoint={new Vector2(0.5, 0.5)}
							Position={bob.map((y) => new UDim2(0.5, 0, 0.5, math.round(y)))}
							Size={UDim2.fromOffset(72, 72)}
							BackgroundTransparency={1}
						>
							<Icon name="coin" size={72} />
						</frame>
					</frame>

					<Text
						text={TEXT.gameName}
						variant="title"
						size={42}
						color={THEME.colors.sun}
						stroke={true}
						strokeColor={THEME.colors.ink}
						strokeThickness={THEME.stroke.thick}
						alignX={Enum.TextXAlignment.Center}
						layoutOrder={2}
					/>

					<Text
						text={TEXT.loading}
						variant="heading"
						size={20}
						color={THEME.colors.ink}
						alignX={Enum.TextXAlignment.Center}
						layoutOrder={3}
					/>

					{loadSlow && (
						<frame
							LayoutOrder={4}
							Size={UDim2.fromOffset(0, 42)}
							AutomaticSize={Enum.AutomaticSize.X}
							BackgroundColor3={THEME.colors.tomato}
							BorderSizePixel={0}
						>
							<uicorner CornerRadius={new UDim(0, THEME.radii.md)} />
							<uistroke
								Color={THEME.colors.ink}
								Thickness={THEME.stroke.thick}
								ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
							/>
							<uipadding
								PaddingLeft={new UDim(0, THEME.spacing.lg)}
								PaddingRight={new UDim(0, THEME.spacing.lg)}
							/>
							<Text
								text={TEXT.tryAgain}
								variant="button"
								size={16}
								color={THEME.colors.white}
								alignX={Enum.TextXAlignment.Center}
								frameSize={UDim2.fromScale(0, 1)}
								automaticSize={Enum.AutomaticSize.X}
							/>
						</frame>
					)}
				</frame>
				</Scaled>
			</frame>
		</screengui>
	);
}
