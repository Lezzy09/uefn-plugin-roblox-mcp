import React, { useBinding, useEffect, useRef } from "@rbxts/react";
import { RunService } from "@rbxts/services";
import { isReducedMotion, SPRINGS } from "../../fx/motion";
import { useSpringControl } from "../hooks/useSpring";
import { THEME } from "../theme";
import { Icon } from "./Icon";
import { Text } from "./Text";

export interface CounterProps {
	readonly value: number;
	readonly pulse: number;
	readonly position?: UDim2;
	readonly anchorPoint?: Vector2;
	readonly coinRef?: React.RefObject<Frame>;
}

function formatCoins(n: number): string {
	const raw = tostring(math.max(0, math.floor(n + 0.5)));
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
 * Chunky coin counter with rolling number binding and spring bump on pickup.
 * Disconnects RenderStepped as soon as the rolling number reaches its target.
 */
export function Counter({ value, pulse, position, anchorPoint, coinRef }: CounterProps) {
	const [displayText, setDisplayText] = useBinding(formatCoins(value));
	const displayedRef = useRef(value);
	const targetRef = useRef(value);
	const connRef = useRef<RBXScriptConnection | undefined>(undefined);

	const bump = useSpringControl(1, SPRINGS.bouncy);

	useEffect(() => {
		targetRef.current = value;
		if (isReducedMotion()) {
			if (connRef.current !== undefined) {
				connRef.current.Disconnect();
				connRef.current = undefined;
			}
			displayedRef.current = value;
			setDisplayText(formatCoins(value));
			return;
		}

		if (displayedRef.current === value) {
			setDisplayText(formatCoins(value));
			return;
		}

		if (connRef.current !== undefined) {
			return;
		}
		connRef.current = RunService.RenderStepped.Connect((dt) => {
			const diff = targetRef.current - displayedRef.current;
			if (math.abs(diff) <= 0.5 || isReducedMotion()) {
				displayedRef.current = targetRef.current;
				setDisplayText(formatCoins(targetRef.current));
				if (connRef.current !== undefined) {
					connRef.current.Disconnect();
					connRef.current = undefined;
				}
				return;
			}
			const stepDt = math.min(dt, 0.05);
			const rate = math.max(math.abs(diff) * 10, 14);
			const delta = math.min(math.abs(diff), rate * stepDt);
			displayedRef.current += diff > 0 ? delta : -delta;
			setDisplayText(formatCoins(displayedRef.current));
		});
	}, [value]);

	useEffect(() => {
		return () => {
			if (connRef.current !== undefined) {
				connRef.current.Disconnect();
				connRef.current = undefined;
			}
		};
	}, []);

	useEffect(() => {
		if (pulse > 0) {
			bump.setTarget(1);
			bump.impulse(3.2);
		}
	}, [pulse]);

	const lipHeight = THEME.lip.button;

	return (
		<frame
			key="CoinCounter"
			Position={position}
			AnchorPoint={anchorPoint}
			Size={UDim2.fromOffset(0, 56 + lipHeight)}
			AutomaticSize={Enum.AutomaticSize.X}
			BackgroundTransparency={1}
		>
			<uiscale Scale={bump.binding} />

			{/* Shadow lip below */}
			<frame
				Position={UDim2.fromOffset(0, lipHeight)}
				Size={new UDim2(1, 0, 1, -lipHeight)}
				BackgroundColor3={THEME.colors.panelLip}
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

			{/* Main pill body */}
			<frame
				Size={new UDim2(0, 0, 1, -lipHeight)}
				AutomaticSize={Enum.AutomaticSize.X}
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
				<uisizeconstraint MinSize={new Vector2(132, 56)} />
				<uipadding
					PaddingLeft={new UDim(0, THEME.spacing.md)}
					PaddingRight={new UDim(0, THEME.spacing.xl)}
				/>
				<uilistlayout
					FillDirection={Enum.FillDirection.Horizontal}
					VerticalAlignment={Enum.VerticalAlignment.Center}
					Padding={new UDim(0, THEME.spacing.md)}
					SortOrder={Enum.SortOrder.LayoutOrder}
				/>

				<frame
					ref={coinRef}
					LayoutOrder={1}
					Size={UDim2.fromOffset(32, 32)}
					BackgroundTransparency={1}
				>
					<Icon name="coin" size={32} />
				</frame>

				<Text
					text={displayText}
					variant="number"
					size={26}
					color={THEME.colors.ink}
					layoutOrder={2}
				/>
			</frame>
		</frame>
	);
}
