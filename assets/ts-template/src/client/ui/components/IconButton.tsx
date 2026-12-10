import React, { useState } from "@rbxts/react";
import { SPRINGS } from "../../fx/motion";
import { playSfx } from "../../fx/sfx";
import { useInputType } from "../hooks/useInputType";
import { useSpringControl } from "../hooks/useSpring";
import { THEME } from "../theme";
import { ButtonVariant } from "./Button";
import { Icon, IconName } from "./Icon";
import { Text } from "./Text";

export interface IconButtonProps {
	readonly icon: IconName;
	readonly variant?: ButtonVariant;
	readonly size?: number;
	readonly iconSize?: number;
	readonly hint?: string;
	readonly active?: boolean;
	readonly position?: UDim2;
	readonly anchorPoint?: Vector2;
	readonly layoutOrder?: number;
	readonly buttonRef?: React.RefObject<TextButton>;
	readonly onPress: () => void;
}

const PALETTES: Record<ButtonVariant, { readonly bg: Color3; readonly hover: Color3; readonly lip: Color3; readonly fg: Color3 }> = {
	primary: { bg: THEME.colors.sun, hover: THEME.colors.sunHover, lip: THEME.colors.sunLip, fg: THEME.colors.ink },
	secondary: { bg: THEME.colors.sky, hover: THEME.colors.skyHover, lip: THEME.colors.skyLip, fg: THEME.colors.ink },
	danger: { bg: THEME.colors.tomato, hover: THEME.colors.tomatoHover, lip: THEME.colors.tomatoLip, fg: THEME.colors.white },
	success: { bg: THEME.colors.teal, hover: THEME.colors.tealHover, lip: THEME.colors.tealLip, fg: THEME.colors.white },
	muted: { bg: THEME.colors.muted, hover: THEME.colors.muted, lip: THEME.colors.mutedLip, fg: THEME.colors.mutedText },
};

/**
 * Chunky square icon button (>= 60x60 virtual px by default so real size stays >= 44px on phones).
 * Shows an optional key/gamepad hint badge in the corner.
 */
export function IconButton({
	icon,
	variant = "primary",
	size = THEME.minTouchSize,
	iconSize = 26,
	hint,
	active = false,
	position,
	anchorPoint,
	layoutOrder,
	buttonRef,
	onPress,
}: IconButtonProps) {
	const inputType = useInputType();
	const [hovered, setHovered] = useState(false);
	const pressSpring = useSpringControl(0, SPRINGS.press);

	const palette = PALETTES[variant];
	const lipHeight = THEME.lip.button;
	const capColor = hovered && inputType === "mouse" ? palette.hover : palette.bg;

	return (
		<frame
			Size={UDim2.fromOffset(size, size + lipHeight)}
			Position={position}
			AnchorPoint={anchorPoint}
			LayoutOrder={layoutOrder}
			BackgroundTransparency={1}
		>
			{/* Darker 5px wooden lip */}
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={UDim2.fromOffset(size, size)}
				BackgroundColor3={palette.lip}
				BorderSizePixel={0}
				ZIndex={1}
			>
				<uicorner CornerRadius={new UDim(0, THEME.radii.lg)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>

			{/* Main clickable cap */}
			<textbutton
				ref={buttonRef}
				Text=""
				AutoButtonColor={false}
				Selectable={true}
				Position={pressSpring.binding.map((p) => UDim2.fromOffset(0, math.round(p * lipHeight)))}
				Size={UDim2.fromOffset(size, size)}
				BackgroundColor3={capColor}
				BorderSizePixel={0}
				ZIndex={2}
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
						pressSpring.setTarget(0);
					},
					InputBegan: (_rbx, input) => {
						if (
							input.UserInputType === Enum.UserInputType.MouseButton1 ||
							input.UserInputType === Enum.UserInputType.Touch ||
							input.KeyCode === Enum.KeyCode.ButtonA
						) {
							pressSpring.setTarget(1);
							playSfx("click");
						}
					},
					InputEnded: (_rbx, input) => {
						if (
							input.UserInputType === Enum.UserInputType.MouseButton1 ||
							input.UserInputType === Enum.UserInputType.Touch ||
							input.KeyCode === Enum.KeyCode.ButtonA
						) {
							pressSpring.setTarget(0);
						}
					},
					Activated: () => {
						pressSpring.setTarget(0);
						onPress();
					},
				}}
			>
				<uicorner CornerRadius={new UDim(0, THEME.radii.lg)} />
				<uistroke
					Color={active ? THEME.colors.white : THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
				<Icon
					name={icon}
					size={iconSize}
					color={palette.fg}
					anchorPoint={new Vector2(0.5, 0.5)}
					position={UDim2.fromScale(0.5, 0.5)}
				/>
			</textbutton>

			{/* Input-aware key or gamepad badge */}
			{hint !== undefined && hint !== "" && (
				<frame
					AnchorPoint={new Vector2(1, 1)}
					Position={new UDim2(1, 5, 1, 2)}
					Size={UDim2.fromOffset(24, 24)}
					BackgroundColor3={THEME.colors.ink}
					BorderSizePixel={0}
					ZIndex={4}
				>
					<uicorner CornerRadius={new UDim(0, THEME.radii.sm)} />
					<uistroke
						Color={THEME.colors.panel}
						Thickness={2}
						ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					/>
					<Text
						text={hint}
						variant="caption"
						size={13}
						color={THEME.colors.panel}
						alignX={Enum.TextXAlignment.Center}
						frameSize={UDim2.fromScale(1, 1)}
					/>
				</frame>
			)}
		</frame>
	);
}
