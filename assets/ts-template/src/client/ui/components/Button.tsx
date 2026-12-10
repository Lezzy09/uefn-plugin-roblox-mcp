import React, { useEffect, useState } from "@rbxts/react";
import { SPRINGS } from "../../fx/motion";
import { playSfx } from "../../fx/sfx";
import { useInputType } from "../hooks/useInputType";
import { useSpringControl } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Icon, IconName } from "./Icon";
import { Text } from "./Text";

export type ButtonVariant = "primary" | "secondary" | "danger" | "success" | "muted";

export interface ButtonProps {
	readonly text?: string;
	readonly price?: number;
	readonly icon?: IconName;
	readonly variant?: ButtonVariant;
	readonly disabled?: boolean;
	readonly busy?: boolean;
	readonly size?: UDim2;
	readonly position?: UDim2;
	readonly anchorPoint?: Vector2;
	readonly layoutOrder?: number;
	readonly pressSound?: "click" | "select" | "none";
	readonly shakeToken?: number;
	readonly buttonRef?: React.RefObject<TextButton>;
	readonly onPress?: () => void;
}

interface Palette {
	readonly bg: Color3;
	readonly hover: Color3;
	readonly lip: Color3;
	readonly text: Color3;
}

const PALETTES: Record<ButtonVariant, Palette> = {
	primary: {
		bg: THEME.colors.sun,
		hover: THEME.colors.sunHover,
		lip: THEME.colors.sunLip,
		text: THEME.colors.ink,
	},
	secondary: {
		bg: THEME.colors.sky,
		hover: THEME.colors.skyHover,
		lip: THEME.colors.skyLip,
		text: THEME.colors.ink,
	},
	danger: {
		bg: THEME.colors.tomato,
		hover: THEME.colors.tomatoHover,
		lip: THEME.colors.tomatoLip,
		text: THEME.colors.white,
	},
	success: {
		bg: THEME.colors.teal,
		hover: THEME.colors.tealHover,
		lip: THEME.colors.tealLip,
		text: THEME.colors.white,
	},
	muted: {
		bg: THEME.colors.muted,
		hover: THEME.colors.muted,
		lip: THEME.colors.mutedLip,
		text: THEME.colors.mutedText,
	},
};

function formatPrice(n: number): string {
	const raw = tostring(math.floor(n));
	let out = "";
	const len = raw.size();
	for (let i = 1; i <= len; i += 1) {
		if (i > 1 && (len - i + 1) % 3 === 0) {
			out += ",";
		}
		out += string.sub(raw, i, i);
	}
	return out;
}

/**
 * Chunky wooden-block button with a 5px darker lip below.
 * Moves down onto its lip immediately at press time.
 */
export function Button({
	text,
	price,
	icon,
	variant = "primary",
	disabled = false,
	busy = false,
	size = UDim2.fromOffset(148, THEME.minTouchSize + THEME.lip.button),
	position,
	anchorPoint,
	layoutOrder,
	pressSound = "click",
	shakeToken = 0,
	buttonRef,
	onPress,
}: ButtonProps) {
	const inputType = useInputType();
	const [hovered, setHovered] = useState(false);

	const pressSpring = useSpringControl(0, SPRINGS.press);
	const shakeSpring = useSpringControl(0, { stiffness: 620, damping: 14, precision: 0.05 });

	useEffect(() => {
		if (shakeToken > 0) {
			shakeSpring.setImmediate(0);
			shakeSpring.impulse(280);
		}
	}, [shakeToken]);

	const inactive = disabled || busy;
	const effectiveVariant: ButtonVariant = disabled && variant !== "success" ? "muted" : variant;
	const palette = PALETTES[effectiveVariant];
	const lipHeight = THEME.lip.button;

	const capColor = hovered && !inactive && inputType === "mouse" ? palette.hover : palette.bg;

	return (
		<frame
			Size={size}
			Position={position}
			AnchorPoint={anchorPoint}
			LayoutOrder={layoutOrder}
			BackgroundTransparency={1}
		>
			<frame
				Size={UDim2.fromScale(1, 1)}
				Position={shakeSpring.binding.map((x) => UDim2.fromOffset(math.round(x), 0))}
				BackgroundTransparency={1}
			>
				{/* Darker 5px wooden lip underneath */}
				<frame
					Position={UDim2.fromOffset(0, lipHeight)}
					Size={new UDim2(1, 0, 1, -lipHeight)}
					BackgroundColor3={palette.lip}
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

				{/* Interactive top cap that drops down onto the lip on press */}
				<textbutton
					ref={buttonRef}
					Text=""
					AutoButtonColor={false}
					Selectable={!inactive}
					Active={!inactive}
					Position={pressSpring.binding.map((p) => UDim2.fromOffset(0, math.round(p * lipHeight)))}
					Size={new UDim2(1, 0, 1, -lipHeight)}
					BackgroundColor3={capColor}
					BackgroundTransparency={busy ? 0.25 : 0}
					BorderSizePixel={0}
					ZIndex={2}
					Event={{
						MouseEnter: () => {
							if (inactive || inputType === "touch") {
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
							if (inactive) {
								return;
							}
							if (
								input.UserInputType === Enum.UserInputType.MouseButton1 ||
								input.UserInputType === Enum.UserInputType.Touch ||
								input.KeyCode === Enum.KeyCode.ButtonA
							) {
								pressSpring.setTarget(1);
								if (pressSound !== "none") {
									playSfx(pressSound);
								}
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
							if (inactive) {
								return;
							}
							pressSpring.setTarget(0);
							if (onPress !== undefined) {
								onPress();
							}
						},
					}}
				>
					<uicorner CornerRadius={new UDim(0, THEME.radii.md)} />
					<uistroke
						Color={THEME.colors.ink}
						Thickness={THEME.stroke.thick}
						ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					/>
					<uipadding
						PaddingLeft={new UDim(0, THEME.spacing.md)}
						PaddingRight={new UDim(0, THEME.spacing.md)}
					/>
					<uilistlayout
						FillDirection={Enum.FillDirection.Horizontal}
						HorizontalAlignment={Enum.HorizontalAlignment.Center}
						VerticalAlignment={Enum.VerticalAlignment.Center}
						Padding={new UDim(0, THEME.spacing.sm)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>

					{icon !== undefined && (
						<Icon name={icon} size={20} color={palette.text} layoutOrder={1} />
					)}

					{price !== undefined && (
						<React.Fragment>
							<Icon name="coin" size={20} layoutOrder={2} />
							<Text
								text={formatPrice(price)}
								variant="button"
								color={palette.text}
								layoutOrder={3}
							/>
						</React.Fragment>
					)}

					{text !== undefined && text !== "" && (
						<Text
							text={text}
							variant="button"
							color={palette.text}
							layoutOrder={4}
						/>
					)}
				</textbutton>
			</frame>
		</frame>
	);
}
