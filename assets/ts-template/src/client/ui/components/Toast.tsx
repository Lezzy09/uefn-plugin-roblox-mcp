import React, { useEffect } from "@rbxts/react";
import { NoticeKind } from "shared/net";
import { SPRINGS } from "../../fx/motion";
import { useSpringControl } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Text } from "./Text";

export interface ToastProps {
	readonly kind: NoticeKind;
	readonly text: string;
	readonly layoutOrder: number;
}

const ACCENT_COLORS: Record<NoticeKind, Color3> = {
	info: THEME.colors.sky,
	success: THEME.colors.teal,
	error: THEME.colors.tomato,
};

/** Single chunky wooden toast notification card with spring pop-in. */
export function Toast({ kind, text, layoutOrder }: ToastProps) {
	const pop = useSpringControl(0, SPRINGS.bouncy);

	useEffect(() => {
		pop.setTarget(1);
	}, []);

	const accent = ACCENT_COLORS[kind];
	const lipHeight = THEME.lip.small;

	return (
		<frame
			LayoutOrder={layoutOrder}
			Size={UDim2.fromOffset(0, 48 + lipHeight)}
			AutomaticSize={Enum.AutomaticSize.X}
			BackgroundTransparency={1}
		>
			<uiscale Scale={pop.binding.map((p) => 0.78 + math.clamp(p, 0, 1.15) * 0.22)} />

			{/* Shadow lip */}
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={new UDim2(1, 0, 1, -lipHeight)}
				BackgroundColor3={THEME.colors.panelLip}
				BorderSizePixel={0}
				ZIndex={1}
			>
				<uicorner CornerRadius={new UDim(0, THEME.radii.md)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>

			{/* Main card */}
			<frame
				Size={new UDim2(0, 0, 1, -lipHeight)}
				AutomaticSize={Enum.AutomaticSize.X}
				BackgroundColor3={THEME.colors.panel}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(0, THEME.radii.md)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
				<uisizeconstraint MaxSize={new Vector2(440, 48)} MinSize={new Vector2(180, 48)} />
				<uipadding
					PaddingLeft={new UDim(0, THEME.spacing.md)}
					PaddingRight={new UDim(0, THEME.spacing.lg)}
				/>
				<uilistlayout
					FillDirection={Enum.FillDirection.Horizontal}
					VerticalAlignment={Enum.VerticalAlignment.Center}
					Padding={new UDim(0, THEME.spacing.md)}
					SortOrder={Enum.SortOrder.LayoutOrder}
				/>

				{/* Color-coded status dot */}
				<frame
					LayoutOrder={1}
					Size={UDim2.fromOffset(14, 14)}
					BackgroundColor3={accent}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(1, 0)} />
					<uistroke
						Color={THEME.colors.ink}
						Thickness={THEME.stroke.thin}
						ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					/>
				</frame>

				<Text
					text={text}
					variant="button"
					size={18}
					color={THEME.colors.ink}
					layoutOrder={2}
				/>
			</frame>
		</frame>
	);
}
