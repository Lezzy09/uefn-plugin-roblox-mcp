import React, { useEffect, useRef, useState } from "@rbxts/react";
import { UserInputService } from "@rbxts/services";
import { SPRINGS } from "../../fx/motion";
import { playSfx } from "../../fx/sfx";
import { useInputType } from "../hooks/useInputType";
import { useSpring } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Text } from "./Text";

export interface SliderProps {
	readonly label: string;
	readonly value: number;
	readonly fillColor?: Color3;
	readonly layoutOrder?: number;
	readonly buttonRef?: React.RefObject<TextButton>;
	readonly onChange: (nextValue: number) => void;
	/** Optional live audio preview callback while dragging or stepping (rate limited internally). */
	readonly onPreviewTick?: () => void;
}

const GAMEPAD_STEP = 0.05;
const PREVIEW_MIN_GAP = 0.09;

/**
 * Chunky slider supporting mouse drag, touch drag, and gamepad left/right steps.
 */
export function Slider({
	label,
	value,
	fillColor = THEME.colors.sun,
	layoutOrder,
	buttonRef,
	onChange,
	onPreviewTick,
}: SliderProps) {
	const inputType = useInputType();
	const internalBtnRef = useRef<TextButton>(undefined);
	const resolvedBtnRef = buttonRef !== undefined ? buttonRef : internalBtnRef;
	const trackRef = useRef<Frame>(undefined);

	const [dragging, setDragging] = useState(false);
	const [selected, setSelected] = useState(false);

	const valueRef = useRef(value);
	valueRef.current = value;

	const onChangeRef = useRef(onChange);
	onChangeRef.current = onChange;

	const onPreviewRef = useRef(onPreviewTick);
	onPreviewRef.current = onPreviewTick;

	const lastPreviewAtRef = useRef(0);
	const lastStickStepAtRef = useRef(0);

	const knobScale = useSpring(dragging ? 1.18 : 1, SPRINGS.snappy);

	const emitValue = (raw: number, allowPreview: boolean) => {
		const clamped = math.round(math.clamp(raw, 0, 1) * 100) / 100;
		if (math.abs(clamped - valueRef.current) < 0.005) {
			return;
		}
		valueRef.current = clamped;
		onChangeRef.current(clamped);

		if (allowPreview && onPreviewRef.current !== undefined) {
			const now = os.clock();
			if (now - lastPreviewAtRef.current >= PREVIEW_MIN_GAP) {
				lastPreviewAtRef.current = now;
				onPreviewRef.current();
			}
		}
	};

	const updateFromScreenX = (screenX: number, allowPreview: boolean) => {
		const track = trackRef.current;
		if (track === undefined) {
			return;
		}
		const width = track.AbsoluteSize.X;
		if (width <= 0) {
			return;
		}
		const ratio = (screenX - track.AbsolutePosition.X) / width;
		emitValue(ratio, allowPreview);
	};

	// Keep gamepad DPad Left/Right trapped on this slider so left/right adjusts value.
	useEffect(() => {
		const btn = resolvedBtnRef.current;
		if (btn !== undefined) {
			btn.NextSelectionLeft = btn;
			btn.NextSelectionRight = btn;
		}
	}, []);

	// Mouse & touch drag listeners active ONLY while dragging.
	useEffect(() => {
		if (!dragging) {
			return;
		}
		const changedConn = UserInputService.InputChanged.Connect((input) => {
			if (
				input.UserInputType === Enum.UserInputType.MouseMovement ||
				input.UserInputType === Enum.UserInputType.Touch
			) {
				updateFromScreenX(input.Position.X, true);
			}
		});
		const endedConn = UserInputService.InputEnded.Connect((input) => {
			if (
				input.UserInputType === Enum.UserInputType.MouseButton1 ||
				input.UserInputType === Enum.UserInputType.Touch
			) {
				setDragging(false);
			}
		});
		return () => {
			changedConn.Disconnect();
			endedConn.Disconnect();
		};
	}, [dragging]);

	// Gamepad left/right step listeners active ONLY while this slider is selected.
	useEffect(() => {
		if (!selected) {
			return;
		}
		const beganConn = UserInputService.InputBegan.Connect((input) => {
			if (input.KeyCode === Enum.KeyCode.DPadLeft) {
				emitValue(valueRef.current - GAMEPAD_STEP, true);
				if (onPreviewRef.current === undefined) {
					playSfx("select");
				}
			} else if (input.KeyCode === Enum.KeyCode.DPadRight) {
				emitValue(valueRef.current + GAMEPAD_STEP, true);
				if (onPreviewRef.current === undefined) {
					playSfx("select");
				}
			}
		});
		const changedConn = UserInputService.InputChanged.Connect((input) => {
			if (input.KeyCode === Enum.KeyCode.Thumbstick1) {
				const x = input.Position.X;
				if (math.abs(x) >= 0.55) {
					const now = os.clock();
					if (now - lastStickStepAtRef.current >= 0.14) {
						lastStickStepAtRef.current = now;
						const dir = x > 0 ? 1 : -1;
						emitValue(valueRef.current + dir * GAMEPAD_STEP, true);
					}
				}
			}
		});
		return () => {
			beganConn.Disconnect();
			changedConn.Disconnect();
		};
	}, [selected]);

	const clamped = math.clamp(value, 0, 1);
	const percentText = `${math.round(clamped * 100)}%`;

	return (
		<frame
			LayoutOrder={layoutOrder}
			Size={new UDim2(1, 0, 0, 102)}
			BackgroundColor3={THEME.colors.panelAlt}
			BorderSizePixel={0}
		>
			<uicorner CornerRadius={new UDim(0, THEME.radii.lg)} />
			<uistroke
				Color={THEME.colors.ink}
				Thickness={THEME.stroke.thick}
				ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
			/>
			<uipadding
				PaddingLeft={new UDim(0, THEME.spacing.lg)}
				PaddingRight={new UDim(0, THEME.spacing.lg)}
				PaddingTop={new UDim(0, THEME.spacing.sm)}
				PaddingBottom={new UDim(0, THEME.spacing.sm)}
			/>

			{/* Label and percentage row */}
			<frame Size={new UDim2(1, 0, 0, 28)} BackgroundTransparency={1}>
				<Text
					text={label}
					variant="heading"
					size={20}
					color={THEME.colors.ink}
					frameSize={new UDim2(1, -68, 1, 0)}
				/>
				<Text
					text={percentText}
					variant="number"
					size={20}
					color={THEME.colors.ink}
					alignX={Enum.TextXAlignment.Right}
					frameSize={UDim2.fromOffset(64, 28)}
					anchorPoint={new Vector2(1, 0)}
					position={UDim2.fromScale(1, 0)}
				/>
			</frame>

			{/* Large interactive drag surface (>= 60 virtual px so real touch target >= 44px on phones) */}
			<textbutton
				ref={resolvedBtnRef}
				Text=""
				AutoButtonColor={false}
				Selectable={true}
				Position={UDim2.fromOffset(0, 28)}
				Size={new UDim2(1, 0, 0, THEME.minTouchSize)}
				BackgroundTransparency={1}
				Event={{
					MouseEnter: () => {
						if (inputType !== "touch") {
							playSfx("hover");
						}
					},
					InputBegan: (_rbx, input) => {
						if (
							input.UserInputType === Enum.UserInputType.MouseButton1 ||
							input.UserInputType === Enum.UserInputType.Touch
						) {
							setDragging(true);
							updateFromScreenX(input.Position.X, true);
							if (onPreviewRef.current === undefined) {
								playSfx("click");
							}
						}
					},
					SelectionGained: () => {
						setSelected(true);
					},
					SelectionLost: () => {
						setSelected(false);
					},
				}}
			>
				{/* Track */}
				<frame
					ref={trackRef}
					AnchorPoint={new Vector2(0, 0.5)}
					Position={new UDim2(0, 10, 0.5, 0)}
					Size={new UDim2(1, -20, 0, 18)}
					BackgroundColor3={THEME.colors.panel}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(1, 0)} />
					<uistroke
						Color={THEME.colors.ink}
						Thickness={THEME.stroke.thick}
						ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					/>

					{/* Fill bar */}
					<frame
						Size={UDim2.fromScale(clamped, 1)}
						BackgroundColor3={fillColor}
						BorderSizePixel={0}
					>
						<uicorner CornerRadius={new UDim(1, 0)} />
					</frame>

					{/* Chunky circular thumb */}
					<frame
						AnchorPoint={new Vector2(0.5, 0.5)}
						Position={UDim2.fromScale(clamped, 0.5)}
						Size={UDim2.fromOffset(30, 30)}
						BackgroundColor3={THEME.colors.panel}
						BorderSizePixel={0}
						ZIndex={3}
					>
						<uiscale Scale={knobScale} />
						<uicorner CornerRadius={new UDim(1, 0)} />
						<uistroke
							Color={THEME.colors.ink}
							Thickness={THEME.stroke.thick}
							ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
						/>
						{/* Center dot */}
						<frame
							AnchorPoint={new Vector2(0.5, 0.5)}
							Position={UDim2.fromScale(0.5, 0.5)}
							Size={UDim2.fromOffset(10, 10)}
							BackgroundColor3={fillColor}
							BorderSizePixel={0}
						>
							<uicorner CornerRadius={new UDim(1, 0)} />
						</frame>
					</frame>
				</frame>
			</textbutton>
		</frame>
	);
}
