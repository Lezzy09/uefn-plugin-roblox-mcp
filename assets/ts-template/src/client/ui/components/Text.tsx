import React from "@rbxts/react";
import { THEME } from "../theme";

export type TextVariant = "title" | "heading" | "button" | "number" | "body" | "caption";

export interface TextProps {
	readonly text: string | React.Binding<string>;
	readonly variant?: TextVariant;
	readonly color?: Color3;
	readonly size?: number;
	readonly alignX?: Enum.TextXAlignment;
	readonly alignY?: Enum.TextYAlignment;
	readonly wrapped?: boolean;
	readonly stroke?: boolean;
	readonly strokeColor?: Color3;
	readonly strokeThickness?: number;
	readonly frameSize?: UDim2;
	readonly automaticSize?: Enum.AutomaticSize;
	readonly position?: UDim2;
	readonly anchorPoint?: Vector2;
	readonly layoutOrder?: number;
	readonly zIndex?: number;
}

const VARIANT_DEFAULTS: Record<TextVariant, { readonly font: Font; readonly size: number }> = {
	title: { font: THEME.fonts.display, size: 30 },
	heading: { font: THEME.fonts.display, size: 22 },
	button: { font: THEME.fonts.display, size: 20 },
	number: { font: THEME.fonts.display, size: 24 },
	body: { font: THEME.fonts.bodyMedium, size: 16 },
	caption: { font: THEME.fonts.bodyBold, size: 14 },
};

export function Text({
	text,
	variant = "body",
	color = THEME.colors.ink,
	size,
	alignX = Enum.TextXAlignment.Left,
	alignY = Enum.TextYAlignment.Center,
	wrapped = false,
	stroke = false,
	strokeColor = THEME.colors.ink,
	strokeThickness = THEME.stroke.thick,
	frameSize,
	automaticSize,
	position,
	anchorPoint,
	layoutOrder,
	zIndex,
}: TextProps) {
	const spec = VARIANT_DEFAULTS[variant];
	const autoSize = automaticSize !== undefined ? automaticSize : frameSize === undefined ? Enum.AutomaticSize.XY : Enum.AutomaticSize.None;
	const resolvedSize = frameSize !== undefined ? frameSize : UDim2.fromOffset(0, 0);

	return (
		<textlabel
			Text={text}
			FontFace={spec.font}
			TextSize={size !== undefined ? size : spec.size}
			TextColor3={color}
			TextXAlignment={alignX}
			TextYAlignment={alignY}
			TextWrapped={wrapped}
			BackgroundTransparency={1}
			Size={resolvedSize}
			AutomaticSize={autoSize}
			Position={position}
			AnchorPoint={anchorPoint}
			LayoutOrder={layoutOrder}
			ZIndex={zIndex}
		>
			{stroke && (
				<uistroke
					Color={strokeColor}
					Thickness={strokeThickness}
					LineJoinMode={Enum.LineJoinMode.Round}
				/>
			)}
		</textlabel>
	);
}
