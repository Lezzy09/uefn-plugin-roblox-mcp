import React from "@rbxts/react";
import { useStore } from "../../store";
import { Scaled } from "../components/Scaled";
import { Toast } from "../components/Toast";
import { THEME } from "../theme";

/** Non-blocking toast stack: max 3 items, newest at the bottom. */
export function Toasts() {
	const toasts = useStore((s) => s.toasts);

	if (toasts.size() === 0) {
		return undefined;
	}

	return (
		<screengui
			key="CoinRushToasts"
			ResetOnSpawn={false}
			ZIndexBehavior={Enum.ZIndexBehavior.Sibling}
			ScreenInsets={Enum.ScreenInsets.CoreUISafeInsets}
			DisplayOrder={THEME.layers.toasts}
		>
			<Scaled>
				<frame
					key="ToastStack"
					AnchorPoint={new Vector2(0.5, 1)}
					Position={new UDim2(0.5, 0, 1, -20)}
					Size={new UDim2(1, -32, 0, 200)}
					BackgroundTransparency={1}
				>
					<uilistlayout
						FillDirection={Enum.FillDirection.Vertical}
						HorizontalAlignment={Enum.HorizontalAlignment.Center}
						VerticalAlignment={Enum.VerticalAlignment.Bottom}
						Padding={new UDim(0, THEME.spacing.sm)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>
					{toasts.map((item, idx) => (
						<Toast key={item.id} kind={item.kind} text={item.text} layoutOrder={idx + 1} />
					))}
				</frame>
			</Scaled>
		</screengui>
	);
}
