import React from "@rbxts/react";
import { useScale } from "../hooks/useScale";

interface ScaledProps {
	readonly children?: React.ReactNode;
	readonly zIndex?: number;
}

/** Fills the screen and scales what is inside. UIScale also shrinks its own frame, so the frame makes up for it. */
export function Scaled({ children, zIndex }: ScaledProps) {
	const scale = useScale();
	return (
		<frame Size={UDim2.fromScale(1 / scale, 1 / scale)} BackgroundTransparency={1} ZIndex={zIndex}>
			<uiscale Scale={scale} />
			{children}
		</frame>
	);
}
