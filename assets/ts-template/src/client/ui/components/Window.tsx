import React, { useEffect, useRef, useState } from "@rbxts/react";
import { SPRINGS } from "../../fx/motion";
import { useGamepadModal } from "../hooks/useLayer";
import { useSpringControl } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Icon, IconName } from "./Icon";
import { IconButton } from "./IconButton";
import { Scaled } from "./Scaled";
import { Text } from "./Text";

export interface WindowProps {
	readonly open: boolean;
	readonly title: string;
	readonly icon?: IconName;
	readonly groupName: string;
	readonly width?: number;
	readonly maxHeight?: number;
	readonly initialFocusRef?: React.RefObject<GuiObject>;
	readonly onClose: () => void;
	readonly children?: React.ReactNode;
}

/**
 * Chunky cream modal window with scrim, open/close spring animation,
 * scrollable body on small screens, and automatic gamepad focus management.
 * Unmounts completely when closed so no invisible Active frame blocks touch movement.
 */
export function Window({
	open,
	title,
	icon,
	groupName,
	width = 560,
	maxHeight = 460,
	initialFocusRef,
	onClose,
	children,
}: WindowProps) {
	const [mounted, setMounted] = useState(open);
	const openRef = useRef(open);
	openRef.current = open;

	const panelRef = useRef<Frame>(undefined);
	const closeBtnRef = useRef<TextButton>(undefined);

	const spring = useSpringControl(open ? 1 : 0, SPRINGS.bouncy, (val) => {
		if (!openRef.current && val <= 0.05) {
			setMounted(false);
		}
	});

	useEffect(() => {
		if (open) {
			setMounted(true);
			spring.setTarget(1);
		} else if (mounted) {
			spring.setTarget(0);
		}
	}, [open]);

	const focusTarget = initialFocusRef !== undefined ? initialFocusRef : closeBtnRef;
	useGamepadModal(open, groupName, panelRef, focusTarget, onClose);

	if (!mounted && !open) {
		return undefined;
	}

	const lipHeight = THEME.lip.panel;

	return (
		<screengui
			key={`Modal_${groupName}`}
			ResetOnSpawn={false}
			ZIndexBehavior={Enum.ZIndexBehavior.Sibling}
			ScreenInsets={Enum.ScreenInsets.None}
			DisplayOrder={THEME.layers.modal}
		>
			{/* Scrim backdrop: clicking closes the window */}
			<textbutton
				key="Scrim"
				Text=""
				AutoButtonColor={false}
				Selectable={false}
				Active={open}
				Size={UDim2.fromScale(1, 1)}
				BackgroundColor3={THEME.colors.scrim}
				BackgroundTransparency={spring.binding.map((p) => 1 - math.clamp(p, 0, 1) * 0.52)}
				BorderSizePixel={0}
				ZIndex={1}
				Event={{
					Activated: () => {
						if (open) {
							onClose();
						}
					},
				}}
			/>

			{/* Scaled modal viewport wrapper */}
			<Scaled zIndex={2}>
				<uipadding
					PaddingTop={new UDim(0, THEME.spacing.xl)}
					PaddingBottom={new UDim(0, THEME.spacing.xl)}
					PaddingLeft={new UDim(0, THEME.spacing.lg)}
					PaddingRight={new UDim(0, THEME.spacing.lg)}
				/>

				{/* Centered animated window */}
				<frame
					ref={panelRef}
					key="PanelWrapper"
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={spring.binding.map((p) => new UDim2(0.5, 0, 0.5, math.round((1 - p) * 28)))}
					Size={new UDim2(0.94, 0, 0.86, 0)}
					BackgroundTransparency={1}
				>
					<uisizeconstraint MaxSize={new Vector2(width, maxHeight + lipHeight)} MinSize={new Vector2(280, 220)} />
					<uiscale Scale={spring.binding.map((p) => 0.86 + math.clamp(p, 0, 1.1) * 0.14)} />

					{/* Darker panel lip below */}
					<frame
						Position={UDim2.fromOffset(0, lipHeight)}
						Size={new UDim2(1, 0, 1, -lipHeight)}
						BackgroundColor3={THEME.colors.panelLip}
						BorderSizePixel={0}
						ZIndex={1}
					>
						<uicorner CornerRadius={new UDim(0, THEME.radii.xl)} />
						<uistroke
							Color={THEME.colors.ink}
							Thickness={THEME.stroke.thick}
							ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
						/>
					</frame>

					{/* Main warm cream wooden panel */}
					<frame
						key="PanelBody"
						Active={true}
						Size={new UDim2(1, 0, 1, -lipHeight)}
						BackgroundColor3={THEME.colors.panel}
						BorderSizePixel={0}
						ZIndex={2}
					>
						<uicorner CornerRadius={new UDim(0, THEME.radii.xl)} />
						<uistroke
							Color={THEME.colors.ink}
							Thickness={THEME.stroke.thick}
							ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
						/>

						{/* Header bar */}
						<frame
							key="Header"
							Size={new UDim2(1, 0, 0, 82)}
							BackgroundTransparency={1}
							ZIndex={3}
						>
							<uipadding
								PaddingLeft={new UDim(0, THEME.spacing.xl)}
								PaddingRight={new UDim(0, THEME.spacing.lg)}
								PaddingTop={new UDim(0, THEME.spacing.sm)}
							/>
							<frame
								Size={new UDim2(1, -76, 1, 0)}
								BackgroundTransparency={1}
							>
								<uilistlayout
									FillDirection={Enum.FillDirection.Horizontal}
									VerticalAlignment={Enum.VerticalAlignment.Center}
									Padding={new UDim(0, THEME.spacing.md)}
									SortOrder={Enum.SortOrder.LayoutOrder}
								/>
								{icon !== undefined && (
									<Icon name={icon} size={30} color={THEME.colors.ink} layoutOrder={1} />
								)}
								<Text
									text={title}
									variant="title"
									size={28}
									color={THEME.colors.ink}
									layoutOrder={2}
								/>
							</frame>

							<IconButton
								icon="close"
								variant="danger"
								size={THEME.minTouchSize}
								iconSize={22}
								anchorPoint={new Vector2(1, 0.5)}
								position={new UDim2(1, 0, 0.5, 0)}
								buttonRef={closeBtnRef}
								onPress={onClose}
							/>
						</frame>

						{/* Chunky divider line */}
						<frame
							Position={UDim2.fromOffset(THEME.spacing.lg, 82)}
							Size={new UDim2(1, -THEME.spacing.lg * 2, 0, 3)}
							BackgroundColor3={THEME.colors.panelLip}
							BorderSizePixel={0}
							ZIndex={3}
						>
							<uicorner CornerRadius={new UDim(1, 0)} />
						</frame>

						{/* Scrollable body so small phones never clip controls */}
						<scrollingframe
							key="Content"
							Position={UDim2.fromOffset(0, 88)}
							Size={new UDim2(1, 0, 1, -96)}
							BackgroundTransparency={1}
							BorderSizePixel={0}
							CanvasSize={UDim2.fromScale(0, 0)}
							AutomaticCanvasSize={Enum.AutomaticSize.Y}
							ScrollingDirection={Enum.ScrollingDirection.Y}
							ElasticBehavior={Enum.ElasticBehavior.WhenScrollable}
							ScrollBarThickness={6}
							ScrollBarImageColor3={THEME.colors.ink}
							ScrollBarImageTransparency={0.4}
							Selectable={false}
							ZIndex={3}
						>
							<uipadding
								PaddingLeft={new UDim(0, THEME.spacing.lg)}
								PaddingRight={new UDim(0, THEME.spacing.lg)}
								PaddingTop={new UDim(0, THEME.spacing.md)}
								PaddingBottom={new UDim(0, THEME.spacing.lg)}
							/>
							<uilistlayout
								FillDirection={Enum.FillDirection.Vertical}
								Padding={new UDim(0, THEME.spacing.md)}
								SortOrder={Enum.SortOrder.LayoutOrder}
							/>
							{children}
						</scrollingframe>
					</frame>
				</frame>
			</Scaled>
		</screengui>
	);
}
