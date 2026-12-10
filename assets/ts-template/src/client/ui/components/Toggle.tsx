import React, { useState } from "@rbxts/react";
import { TEXT } from "shared/text";
import { SPRINGS } from "../../fx/motion";
import { playSfx } from "../../fx/sfx";
import { useInputType } from "../hooks/useInputType";
import { useSpring } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Text } from "./Text";

export interface ToggleProps {
	readonly label: string;
	readonly value: boolean;
	readonly layoutOrder?: number;
	readonly buttonRef?: React.RefObject<TextButton>;
	readonly onChange: (nextValue: boolean) => void;
}

/** Chunky wooden-block On/Off toggle with a spring-animated knob. */
export function Toggle({ label, value, layoutOrder, buttonRef, onChange }: ToggleProps) {
	const inputType = useInputType();
	const [hovered, setHovered] = useState(false);
	const slide = useSpring(value ? 1 : 0, SPRINGS.bouncy);

	const trackWidth = 104;
	const trackHeight = 46;
	const knobSize = 36;
	const pad = 5;
	const travel = trackWidth - knobSize - pad * 2;

	const trackColor = value
		? hovered && inputType === "mouse"
			? THEME.colors.tealHover
			: THEME.colors.teal
		: hovered && inputType === "mouse"
			? THEME.colors.panelLip
			: THEME.colors.muted;

	return (
		<textbutton
			ref={buttonRef}
			Text=""
			AutoButtonColor={false}
			Selectable={true}
			LayoutOrder={layoutOrder}
			Size={new UDim2(1, 0, 0, 70)}
			BackgroundColor3={THEME.colors.panelAlt}
			BorderSizePixel={0}
			Event={{
				MouseEnter: () => {
					if (inputType === "touch") {
						return;
					}
					setHovered(true);
					playSfx("hover");
				},
				MouseLeave: () => {
					setHovered(false);
				},
				InputBegan: (_rbx, input) => {
					if (
						input.UserInputType === Enum.UserInputType.MouseButton1 ||
						input.UserInputType === Enum.UserInputType.Touch ||
						input.KeyCode === Enum.KeyCode.ButtonA
					) {
						playSfx("select");
					}
				},
				Activated: () => {
					onChange(!value);
				},
			}}
		>
			<uicorner CornerRadius={new UDim(0, THEME.radii.lg)} />
			<uistroke
				Color={THEME.colors.ink}
				Thickness={THEME.stroke.thick}
				ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
			/>
			<uipadding
				PaddingLeft={new UDim(0, THEME.spacing.lg)}
				PaddingRight={new UDim(0, THEME.spacing.md)}
			/>

			<Text
				text={label}
				variant="heading"
				size={20}
				color={THEME.colors.ink}
				frameSize={new UDim2(1, -124, 1, 0)}
			/>

			<frame
				AnchorPoint={new Vector2(1, 0.5)}
				Position={new UDim2(1, 0, 0.5, 0)}
				Size={UDim2.fromOffset(trackWidth, trackHeight)}
				BackgroundColor3={trackColor}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>

				{/* On/Off text positioned opposite the knob */}
				<Text
					text={value ? TEXT.on : TEXT.off}
					variant="button"
					size={16}
					color={value ? THEME.colors.white : THEME.colors.ink}
					alignX={value ? Enum.TextXAlignment.Left : Enum.TextXAlignment.Right}
					frameSize={new UDim2(1, -24, 1, 0)}
					position={UDim2.fromOffset(12, 0)}
					zIndex={1}
				/>

				{/* Sliding chunky cream knob */}
				<frame
					AnchorPoint={new Vector2(0, 0.5)}
					Position={slide.map((t) => new UDim2(0, math.round(pad + t * travel), 0.5, 0))}
					Size={UDim2.fromOffset(knobSize, knobSize)}
					BackgroundColor3={THEME.colors.panel}
					BorderSizePixel={0}
					ZIndex={2}
				>
					<uicorner CornerRadius={new UDim(1, 0)} />
					<uistroke
						Color={THEME.colors.ink}
						Thickness={THEME.stroke.thick}
						ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					/>
				</frame>
			</frame>
		</textbutton>
	);
}
