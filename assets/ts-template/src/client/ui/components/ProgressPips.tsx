import React from "@rbxts/react";
import { THEME } from "../theme";

export interface ProgressPipsProps {
	readonly current: number;
	readonly max: number;
	readonly layoutOrder?: number;
}

/** Chunky upgrade level pips: teal when owned, warm cream-alt when empty. */
export function ProgressPips({ current, max, layoutOrder }: ProgressPipsProps) {
	const pips: Array<React.ReactElement> = [];
	const pipWidth = max > 8 ? 16 : 20;

	for (let i = 1; i <= max; i += 1) {
		const filled = i <= current;
		pips.push(
			<frame
				key={`pip-${i}`}
				LayoutOrder={i}
				Size={UDim2.fromOffset(pipWidth, 12)}
				BackgroundColor3={filled ? THEME.colors.teal : THEME.colors.panelAlt}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0, 4)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thin}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>,
		);
	}

	return (
		<frame
			LayoutOrder={layoutOrder}
			Size={UDim2.fromOffset(0, 14)}
			AutomaticSize={Enum.AutomaticSize.X}
			BackgroundTransparency={1}
		>
			<uilistlayout
				FillDirection={Enum.FillDirection.Horizontal}
				VerticalAlignment={Enum.VerticalAlignment.Center}
				Padding={new UDim(0, 4)}
				SortOrder={Enum.SortOrder.LayoutOrder}
			/>
			{pips}
		</frame>
	);
}
