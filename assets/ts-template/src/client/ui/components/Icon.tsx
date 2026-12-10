import React from "@rbxts/react";
import { THEME } from "../theme";

export type IconName = "coin" | "gear" | "arrowUp" | "close" | "speed" | "jump" | "value";

export interface IconProps {
	readonly name: IconName;
	readonly size?: number;
	readonly color?: Color3;
	readonly position?: UDim2;
	readonly anchorPoint?: Vector2;
	readonly layoutOrder?: number;
	readonly zIndex?: number;
}

function CoinGraphic({ size }: { readonly size: number }) {
	const strokeThickness = math.max(2, math.round(size * 0.095));
	return (
		<frame
			Size={UDim2.fromScale(1, 1)}
			BackgroundColor3={THEME.colors.sun}
			BorderSizePixel={0}
		>
			<uicorner CornerRadius={new UDim(1, 0)} />
			{/* Subtle gradient allowed only on the coin. */}
			<uigradient
				Rotation={90}
				Color={new ColorSequence(THEME.colors.coinLight, THEME.colors.coinDeep)}
			/>
			<uistroke
				Color={THEME.colors.ink}
				Thickness={strokeThickness}
				ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
			/>
			{/* Inner rim */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.72, 0.72)}
				BackgroundTransparency={1}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.coinRim}
					Thickness={math.max(1.5, size * 0.06)}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
			</frame>
			{/* Center vertical bar */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.2, 0.44)}
				BackgroundColor3={THEME.colors.coinRim}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function GearGraphic({ color }: { readonly color: Color3 }) {
	const angles = [0, 45, 90, 135];
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			{angles.map((angle) => (
				<frame
					key={`tooth-${angle}`}
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromScale(0.26, 0.96)}
					Rotation={angle}
					BackgroundColor3={color}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(0.3, 0)} />
				</frame>
			))}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.68, 0.68)}
				BackgroundColor3={color}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.32, 0.32)}
				BackgroundColor3={THEME.colors.panel}
				BorderSizePixel={0}
				ZIndex={3}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function ArrowUpGraphic({ color }: { readonly color: Color3 }) {
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			{/* Stem */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.58)}
				Size={UDim2.fromScale(0.24, 0.66)}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			{/* Left head arm */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.35, 0.34)}
				Size={UDim2.fromScale(0.22, 0.48)}
				Rotation={45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			{/* Right head arm */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.65, 0.34)}
				Size={UDim2.fromScale(0.22, 0.48)}
				Rotation={-45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function CloseGraphic({ color }: { readonly color: Color3 }) {
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.24, 0.92)}
				Rotation={45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.5)}
				Size={UDim2.fromScale(0.24, 0.92)}
				Rotation={-45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function SpeedGraphic({ color }: { readonly color: Color3 }) {
	const offsets = [0.33, 0.68];
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			{offsets.map((x, idx) => (
				<React.Fragment key={`chev-${idx}`}>
					<frame
						AnchorPoint={new Vector2(0.5, 0.5)}
						Position={UDim2.fromScale(x, 0.36)}
						Size={UDim2.fromScale(0.18, 0.44)}
						Rotation={-45}
						BackgroundColor3={color}
						BorderSizePixel={0}
					>
						<uicorner CornerRadius={new UDim(1, 0)} />
					</frame>
					<frame
						AnchorPoint={new Vector2(0.5, 0.5)}
						Position={UDim2.fromScale(x, 0.64)}
						Size={UDim2.fromScale(0.18, 0.44)}
						Rotation={45}
						BackgroundColor3={color}
						BorderSizePixel={0}
					>
						<uicorner CornerRadius={new UDim(1, 0)} />
					</frame>
				</React.Fragment>
			))}
		</frame>
	);
}

function JumpGraphic({ color }: { readonly color: Color3 }) {
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			{/* Arrow */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.44)}
				Size={UDim2.fromScale(0.22, 0.56)}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.36, 0.28)}
				Size={UDim2.fromScale(0.2, 0.42)}
				Rotation={45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.64, 0.28)}
				Size={UDim2.fromScale(0.2, 0.42)}
				Rotation={-45}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
			{/* Ground spring bar */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.5, 0.86)}
				Size={UDim2.fromScale(0.76, 0.16)}
				BackgroundColor3={color}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
			</frame>
		</frame>
	);
}

function ValueGraphic({ size }: { readonly size: number }) {
	return (
		<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.45, 0.55)}
				Size={UDim2.fromScale(0.76, 0.76)}
				BackgroundTransparency={1}
			>
				<CoinGraphic size={math.round(size * 0.76)} />
			</frame>
			{/* Plus sparkle badge */}
			<frame
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={UDim2.fromScale(0.78, 0.24)}
				Size={UDim2.fromScale(0.4, 0.4)}
				BackgroundColor3={THEME.colors.teal}
				BorderSizePixel={0}
				ZIndex={3}
			>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={2}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
				<frame
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromScale(0.6, 0.22)}
					BackgroundColor3={THEME.colors.white}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(1, 0)} />
				</frame>
				<frame
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromScale(0.22, 0.6)}
					BackgroundColor3={THEME.colors.white}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(1, 0)} />
				</frame>
			</frame>
		</frame>
	);
}

/** Pure frame-drawn chunky icons (no image asset IDs, no emoji). */
export function Icon({
	name,
	size = 24,
	color = THEME.colors.ink,
	position,
	anchorPoint,
	layoutOrder,
	zIndex,
}: IconProps) {
	return (
		<frame
			Size={UDim2.fromOffset(size, size)}
			Position={position}
			AnchorPoint={anchorPoint}
			LayoutOrder={layoutOrder}
			ZIndex={zIndex}
			BackgroundTransparency={1}
		>
			{name === "coin" && <CoinGraphic size={size} />}
			{name === "gear" && <GearGraphic color={color} />}
			{name === "arrowUp" && <ArrowUpGraphic color={color} />}
			{name === "close" && <CloseGraphic color={color} />}
			{name === "speed" && <SpeedGraphic color={color} />}
			{name === "jump" && <JumpGraphic color={color} />}
			{name === "value" && <ValueGraphic size={size} />}
		</frame>
	);
}
