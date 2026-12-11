import React, { useBinding, useEffect, useRef, useState } from "@rbxts/react";
import { RunService } from "@rbxts/services";
import { findAbility, SpecialId } from "shared/abilities";
import { SPRINGS } from "../fx/motion";
import { playSfx } from "../fx/sfx";
import { useStore } from "../store";
import { Scaled } from "../ui/components/Scaled";
import { Text } from "../ui/components/Text";
import { useInputType } from "../ui/hooks/useInputType";
import { useSpringControl } from "../ui/hooks/useSpring";
import { THEME } from "../ui/theme";
import { getCooldownEnd, subscribeCooldowns, triggerAbility } from "./actions";
import { holdGuard } from "../combat/guard";
import { punch } from "./combo";

const BUTTON_SIZE = 74;

const SWEEP_TRANSPARENCY = new NumberSequence([
	new NumberSequenceKeypoint(0, 0),
	new NumberSequenceKeypoint(0.499, 0),
	new NumberSequenceKeypoint(0.501, 1),
	new NumberSequenceKeypoint(1, 1),
]);

interface AbilityStyle {
	readonly bg: Color3;
	readonly hover: Color3;
	readonly lip: Color3;
	readonly keyHint: string;
	readonly padHint: string;
}

const ABILITY_STYLES: Record<SpecialId, AbilityStyle> = {
	thunder: {
		bg: THEME.colors.sun,
		hover: THEME.colors.sunHover,
		lip: THEME.colors.sunLip,
		keyHint: "Q",
		padHint: "X",
	},
	dragon: {
		bg: THEME.colors.tomato,
		hover: THEME.colors.tomatoHover,
		lip: THEME.colors.tomatoLip,
		keyHint: "E",
		padHint: "R1",
	},
};

/** A front-facing fist: four knuckles over the palm, the thumb folded across. */
function FistIcon() {
	const knuckles = [0, 1, 2, 3];
	return (
		<frame
			AnchorPoint={new Vector2(0.5, 0.5)}
			Position={UDim2.fromScale(0.5, 0.52)}
			Size={UDim2.fromOffset(56, 52)}
			BackgroundTransparency={1}
		>
			{/* Palm */}
			<frame
				Position={UDim2.fromScale(0.08, 0.3)}
				Size={UDim2.fromScale(0.84, 0.66)}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.28, 0)} />
			</frame>
			{/* Knuckles, each with a light top so they read as separate fingers */}
			{knuckles.map((i) => (
				<frame
					key={`knuckle${i}`}
					Position={UDim2.fromScale(0.08 + i * 0.21, 0.04 + (i === 0 || i === 3 ? 0.06 : 0))}
					Size={UDim2.fromScale(0.21, 0.44)}
					BackgroundColor3={THEME.colors.ink}
					BorderSizePixel={0}
					ZIndex={2}
				>
					<uicorner CornerRadius={new UDim(0.5, 0)} />
					<frame
						AnchorPoint={new Vector2(0.5, 0)}
						Position={UDim2.fromScale(0.5, 0.16)}
						Size={UDim2.fromScale(0.42, 0.16)}
						BackgroundColor3={THEME.colors.panel}
						BackgroundTransparency={0.25}
						BorderSizePixel={0}
						ZIndex={3}
					>
						<uicorner CornerRadius={new UDim(0.5, 0)} />
					</frame>
				</frame>
			))}
			{/* Thumb across the fingers */}
			<frame
				Position={UDim2.fromScale(0.12, 0.5)}
				Size={UDim2.fromScale(0.58, 0.2)}
				Rotation={-6}
				BackgroundColor3={THEME.colors.sun}
				BorderSizePixel={0}
				ZIndex={4}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
				<uistroke Color={THEME.colors.ink} Thickness={2.5} />
			</frame>
		</frame>
	);
}

function ThunderIcon() {
	return (
		<frame
			AnchorPoint={new Vector2(0.5, 0.5)}
			Position={UDim2.fromScale(0.5, 0.5)}
			Size={UDim2.fromOffset(38, 38)}
			BackgroundTransparency={1}
		>
			{/* Upper angled bolt bar */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.46, 0.3)}
				Size={UDim2.fromScale(0.28, 0.52)}
				Rotation={26}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.3, 0)} />
			</frame>
			{/* Middle lightning jog */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.49)}
				Size={UDim2.fromScale(0.54, 0.2)}
				Rotation={-8}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.3, 0)} />
			</frame>
			{/* Lower bolt strike */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.54, 0.7)}
				Size={UDim2.fromScale(0.26, 0.52)}
				Rotation={26}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.3, 0)} />
			</frame>
			{/* Bright core highlight */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.48, 0.34)}
				Size={UDim2.fromScale(0.11, 0.28)}
				Rotation={26}
				BackgroundColor3={THEME.colors.white}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function DragonIcon() {
	return (
		<frame
			AnchorPoint={new Vector2(0.5, 0.5)}
			Position={UDim2.fromScale(0.5, 0.52)}
			Size={UDim2.fromOffset(38, 38)}
			BackgroundTransparency={1}
		>
			{/* Outer flame crest */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.6)}
				Size={UDim2.fromScale(0.68, 0.68)}
				BackgroundColor3={THEME.colors.sun}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={2}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>
			{/* Main upright flame tip */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.52, 0.34)}
				Size={UDim2.fromScale(0.36, 0.54)}
				Rotation={14}
				BackgroundColor3={THEME.colors.sun}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
			</frame>
			{/* Side horn flame tongue */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.28, 0.44)}
				Size={UDim2.fromScale(0.24, 0.4)}
				Rotation={-24}
				BackgroundColor3={THEME.colors.sun}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
			</frame>
			{/* Hot white-gold inner core */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.66)}
				Size={UDim2.fromScale(0.36, 0.38)}
				BackgroundColor3={THEME.colors.white}
				BorderSizePixel={0}
				ZIndex={3}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			{/* Dark eye slit for dragon read */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.62)}
				Size={UDim2.fromScale(0.22, 0.1)}
				Rotation={-12}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
				ZIndex={4}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function formatSeconds(remaining: number): string {
	if (remaining <= 0) {
		return "";
	}
	if (remaining < 1) {
		return string.format("%.1f", remaining);
	}
	return tostring(math.ceil(remaining));
}

interface AbilityCircleButtonProps {
	readonly id: SpecialId;
	readonly layoutOrder: number;
}

function AbilityCircleButton({ id, layoutOrder }: AbilityCircleButtonProps) {
	const inputType = useInputType();
	const [hovered, setHovered] = useState(false);
	const [coolingDown, setCoolingDown] = useState(false);
	const [fraction, setFraction] = useBinding(0);
	const [secondsText, setSecondsText] = useBinding("");
	const pressSpring = useSpringControl(0, SPRINGS.press);

	const ability = findAbility(id);
	const totalCooldown = ability !== undefined ? ability.cooldown : 1;
	const style = ABILITY_STYLES[id];
	const hint = inputType === "mouse" ? style.keyHint : inputType === "gamepad" ? style.padHint : undefined;

	useEffect(() => {
		let stepConn: RBXScriptConnection | undefined;

		const stopStepper = () => {
			if (stepConn !== undefined) {
				stepConn.Disconnect();
				stepConn = undefined;
			}
		};

		const syncCooldown = () => {
			const remaining = getCooldownEnd(id) - os.clock();
			if (remaining <= 0) {
				stopStepper();
				setFraction(0);
				setSecondsText("");
				setCoolingDown(false);
				return;
			}

			setCoolingDown(true);
			setFraction(math.clamp(remaining / totalCooldown, 0, 1));
			setSecondsText(formatSeconds(remaining));

			if (stepConn === undefined) {
				stepConn = RunService.RenderStepped.Connect(() => {
					const left = getCooldownEnd(id) - os.clock();
					if (left <= 0) {
						stopStepper();
						setFraction(0);
						setSecondsText("");
						setCoolingDown(false);
						return;
					}
					setFraction(math.clamp(left / totalCooldown, 0, 1));
					setSecondsText(formatSeconds(left));
				});
			}
		};

		syncCooldown();
		const unsubscribe = subscribeCooldowns(syncCooldown);
		return () => {
			unsubscribe();
			stopStepper();
		};
	}, [id, totalCooldown]);

	const lipHeight = THEME.lip.button;
	const capColor = hovered && inputType === "mouse" && !coolingDown ? style.hover : style.bg;

	return (
		<frame
			Size={UDim2.fromOffset(BUTTON_SIZE, BUTTON_SIZE + lipHeight)}
			LayoutOrder={layoutOrder}
			BackgroundTransparency={1}
		>
			{/* Chunky wooden lip */}
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={UDim2.fromOffset(BUTTON_SIZE, BUTTON_SIZE)}
				BackgroundColor3={style.lip}
				BorderSizePixel={0}
				ZIndex={1}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>

			{/* Round clickable cap */}
			<textbutton
				Text=""
				AutoButtonColor={false}
				Selectable={false}
				Position={pressSpring.binding.map((p) => UDim2.fromOffset(0, math.round(p * lipHeight)))}
				Size={UDim2.fromOffset(BUTTON_SIZE, BUTTON_SIZE)}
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
							input.UserInputType === Enum.UserInputType.Touch
						) {
							pressSpring.setTarget(1);
						}
					},
					InputEnded: (_rbx, input) => {
						if (
							input.UserInputType === Enum.UserInputType.MouseButton1 ||
							input.UserInputType === Enum.UserInputType.Touch
						) {
							pressSpring.setTarget(0);
						}
					},
					Activated: () => {
						pressSpring.setTarget(0);
						triggerAbility(id);
					},
				}}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>

				{id === "thunder" ? <ThunderIcon /> : <DragonIcon />}

				{/* Circular radial dark cooldown sweep (two clipped halves with UIGradient) */}
				{coolingDown && (
					<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1} ZIndex={5}>
						{/* Right half: 12 o'clock to 6 o'clock */}
						<frame
							Position={UDim2.fromScale(0.5, 0)}
							Size={UDim2.fromScale(0.5, 1)}
							BackgroundTransparency={1}
							ClipsDescendants={true}
							Visible={fraction.map((f) => f > 0.5)}
						>
							<frame
								Position={UDim2.fromScale(-1, 0)}
								Size={UDim2.fromScale(2, 1)}
								BackgroundColor3={THEME.colors.scrim}
								BackgroundTransparency={0.32}
								BorderSizePixel={0}
							>
								<uicorner CornerRadius={new UDim(1, 0)} />
								<uigradient
									Transparency={SWEEP_TRANSPARENCY}
									Rotation={fraction.map((f) => 180 + (1 - math.clamp(f, 0.5, 1)) * 360)}
								/>
							</frame>
						</frame>

						{/* Left half: 6 o'clock to 12 o'clock */}
						<frame
							Position={UDim2.fromScale(0, 0)}
							Size={UDim2.fromScale(0.5, 1)}
							BackgroundTransparency={1}
							ClipsDescendants={true}
						>
							<frame
								Position={UDim2.fromScale(0, 0)}
								Size={UDim2.fromScale(2, 1)}
								BackgroundColor3={THEME.colors.scrim}
								BackgroundTransparency={0.32}
								BorderSizePixel={0}
							>
								<uicorner CornerRadius={new UDim(1, 0)} />
								<uigradient
									Transparency={SWEEP_TRANSPARENCY}
									Rotation={fraction.map((f) => (f >= 0.5 ? 0 : (0.5 - math.max(f, 0)) * 360))}
								/>
							</frame>
						</frame>

						<Text
							text={secondsText}
							variant="number"
							size={24}
							color={THEME.colors.white}
							stroke={true}
							strokeThickness={THEME.stroke.thick}
							alignX={Enum.TextXAlignment.Center}
							frameSize={UDim2.fromScale(1, 1)}
							zIndex={6}
						/>
					</frame>
				)}
			</textbutton>

			{/* Key / gamepad hint badge */}
			{hint !== undefined && hint !== "" && (
				<frame
					AnchorPoint={new Vector2(1, 1)}
					Position={new UDim2(1, 4, 1, 2)}
					Size={UDim2.fromOffset(26, 24)}
					BackgroundColor3={THEME.colors.ink}
					BorderSizePixel={0}
					ZIndex={7}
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

const PUNCH_SIZE = 96;
/** While the punch button is held, it keeps punching (the combo buffers the presses). */
const PUNCH_REPEAT = 0.12;

/** Touch only: the big punch button (left click and R2 punch on the other devices). Fires on press, repeats while held. */
function PunchButton() {
	const pressSpring = useSpringControl(0, SPRINGS.press);
	const lipHeight = THEME.lip.button;
	const held = useRef(false);

	const startHold = () => {
		if (held.current) {
			return;
		}
		held.current = true;
		pressSpring.setTarget(1);
		punch();
		task.spawn(() => {
			while (held.current) {
				task.wait(PUNCH_REPEAT);
				if (held.current) {
					punch();
				}
			}
		});
	};
	const endHold = () => {
		held.current = false;
		pressSpring.setTarget(0);
	};

	return (
		<frame
			AnchorPoint={new Vector2(1, 1)}
			Position={new UDim2(1, -(22 + BUTTON_SIZE * 2 + 16 + 18), 1, -138)}
			Size={UDim2.fromOffset(PUNCH_SIZE, PUNCH_SIZE + lipHeight)}
			BackgroundTransparency={1}
		>
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={UDim2.fromOffset(PUNCH_SIZE, PUNCH_SIZE)}
				BackgroundColor3={THEME.colors.tealLip}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke Color={THEME.colors.ink} Thickness={THEME.stroke.thick} ApplyStrokeMode={Enum.ApplyStrokeMode.Border} />
			</frame>
			<textbutton
				Text=""
				AutoButtonColor={false}
				Selectable={false}
				Position={pressSpring.binding.map((p) => UDim2.fromOffset(0, math.round(p * lipHeight)))}
				Size={UDim2.fromOffset(PUNCH_SIZE, PUNCH_SIZE)}
				BackgroundColor3={THEME.colors.teal}
				BorderSizePixel={0}
				ZIndex={2}
				Event={{
					InputBegan: (_rbx, input) => {
						if (input.UserInputType === Enum.UserInputType.Touch) {
							startHold();
						}
					},
					InputEnded: (_rbx, input) => {
						if (input.UserInputType === Enum.UserInputType.Touch) {
							endHold();
						}
					},
					MouseLeave: endHold,
				}}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke Color={THEME.colors.ink} Thickness={THEME.stroke.thick} ApplyStrokeMode={Enum.ApplyStrokeMode.Border} />
				<FistIcon />
			</textbutton>
		</frame>
	);
}

const GUARD_SIZE = 66;

/** A shield: a rounded plate pointed at the bottom, with a light bar across. */
function ShieldIcon() {
	return (
		<frame
			AnchorPoint={new Vector2(0.5, 0.5)}
			Position={UDim2.fromScale(0.5, 0.5)}
			Size={UDim2.fromOffset(32, 36)}
			BackgroundTransparency={1}
		>
			<frame Size={UDim2.fromScale(1, 0.62)} BackgroundColor3={THEME.colors.ink} BorderSizePixel={0}>
				<uicorner CornerRadius={new UDim(0.22, 0)} />
			</frame>
			{/* The point: a square turned 45 degrees under the plate */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.6)}
				Size={UDim2.fromScale(0.62, 0.55)}
				Rotation={45}
				BackgroundColor3={THEME.colors.ink}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.18, 0)} />
			</frame>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.36)}
				Size={UDim2.fromScale(0.56, 0.14)}
				BackgroundColor3={THEME.colors.panel}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
			</frame>
		</frame>
	);
}

/** Touch only: hold to guard (F and L2 on the other devices). Above the punch button. */
function GuardButton() {
	const pressSpring = useSpringControl(0, SPRINGS.press);
	const lipHeight = THEME.lip.button;
	const release = () => {
		pressSpring.setTarget(0);
		holdGuard(false);
	};
	return (
		<frame
			AnchorPoint={new Vector2(0.5, 1)}
			Position={new UDim2(1, -(22 + BUTTON_SIZE * 2 + 16 + 18 + PUNCH_SIZE / 2), 1, -(138 + PUNCH_SIZE + lipHeight + 14))}
			Size={UDim2.fromOffset(GUARD_SIZE, GUARD_SIZE + lipHeight)}
			BackgroundTransparency={1}
		>
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={UDim2.fromOffset(GUARD_SIZE, GUARD_SIZE)}
				BackgroundColor3={THEME.colors.skyLip}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke Color={THEME.colors.ink} Thickness={THEME.stroke.thick} ApplyStrokeMode={Enum.ApplyStrokeMode.Border} />
			</frame>
			<textbutton
				Text=""
				AutoButtonColor={false}
				Selectable={false}
				Position={pressSpring.binding.map((p) => UDim2.fromOffset(0, math.round(p * lipHeight)))}
				Size={UDim2.fromOffset(GUARD_SIZE, GUARD_SIZE)}
				BackgroundColor3={THEME.colors.sky}
				BorderSizePixel={0}
				ZIndex={2}
				Event={{
					InputBegan: (_rbx, input) => {
						if (input.UserInputType === Enum.UserInputType.Touch) {
							pressSpring.setTarget(1);
							holdGuard(true);
						}
					},
					InputEnded: (_rbx, input) => {
						if (input.UserInputType === Enum.UserInputType.Touch) {
							release();
						}
					},
					MouseLeave: release,
				}}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke Color={THEME.colors.ink} Thickness={THEME.stroke.thick} ApplyStrokeMode={Enum.ApplyStrokeMode.Border} />
				<ShieldIcon />
			</textbutton>
		</frame>
	);
}

/** Two round chunky ability buttons bottom-right above the mobile jump button; hidden when a window is open. */
export function AbilityButtons() {
	const loaded = useStore((s) => s.loaded);
	const inputType = useInputType();
	const currentScreen = useStore((s) => s.openScreen);

	if (!loaded) {
		return undefined;
	}

	return (
		<screengui
			key="AbilityButtons"
			ResetOnSpawn={false}
			Enabled={currentScreen === undefined}
			ZIndexBehavior={Enum.ZIndexBehavior.Sibling}
			ScreenInsets={Enum.ScreenInsets.CoreUISafeInsets}
			DisplayOrder={THEME.layers.hud}
		>
			<Scaled>
				<frame
					key="AbilityTray"
					AnchorPoint={new Vector2(1, 1)}
					Position={new UDim2(1, -22, 1, -138)}
					Size={UDim2.fromOffset(BUTTON_SIZE * 2 + 16, BUTTON_SIZE + THEME.lip.button)}
					BackgroundTransparency={1}
				>
					<uilistlayout
						FillDirection={Enum.FillDirection.Horizontal}
						HorizontalAlignment={Enum.HorizontalAlignment.Right}
						VerticalAlignment={Enum.VerticalAlignment.Bottom}
						Padding={new UDim(0, 16)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>
					<AbilityCircleButton id="thunder" layoutOrder={1} />
					<AbilityCircleButton id="dragon" layoutOrder={2} />
				</frame>
				{inputType === "touch" && <PunchButton />}
				{inputType === "touch" && <GuardButton />}
			</Scaled>
		</screengui>
	);
}
