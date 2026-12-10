import React, { useBinding, useEffect, useRef } from "@rbxts/react";
import { RunService } from "@rbxts/services";
import { isReducedMotion, SpringConfig, SPRINGS, stepSpring } from "../../fx/motion";

export interface SpringControl {
	readonly binding: React.Binding<number>;
	readonly setTarget: (nextTarget: number) => void;
	readonly setImmediate: (nextValue: number) => void;
	readonly impulse: (velocityDelta: number) => void;
}

/**
 * Spring-driven number binding. Connects to RenderStepped ONLY while moving
 * and disconnects immediately once settled or unmounted.
 */
export function useSpringControl(
	initialValue: number,
	config: SpringConfig = SPRINGS.snappy,
	onSettle?: (value: number) => void,
): SpringControl {
	const [binding, setBinding] = useBinding(initialValue);

	const valueRef = useRef(initialValue);
	const velocityRef = useRef(0);
	const targetRef = useRef(initialValue);
	const configRef = useRef(config);
	configRef.current = config;

	const onSettleRef = useRef(onSettle);
	onSettleRef.current = onSettle;

	const connRef = useRef<RBXScriptConnection | undefined>(undefined);

	const stop = () => {
		if (connRef.current !== undefined) {
			connRef.current.Disconnect();
			connRef.current = undefined;
		}
	};

	const start = () => {
		if (connRef.current !== undefined) {
			return;
		}
		connRef.current = RunService.RenderStepped.Connect((dt) => {
			if (isReducedMotion()) {
				valueRef.current = targetRef.current;
				velocityRef.current = 0;
				setBinding(targetRef.current);
				stop();
				if (onSettleRef.current !== undefined) {
					onSettleRef.current(targetRef.current);
				}
				return;
			}

			const [nextVal, nextVel, settled] = stepSpring(
				valueRef.current,
				velocityRef.current,
				targetRef.current,
				configRef.current,
				dt,
			);
			valueRef.current = nextVal;
			velocityRef.current = nextVel;
			setBinding(nextVal);

			if (settled) {
				stop();
				if (onSettleRef.current !== undefined) {
					onSettleRef.current(nextVal);
				}
			}
		});
	};

	const setImmediate = (nextValue: number) => {
		stop();
		valueRef.current = nextValue;
		targetRef.current = nextValue;
		velocityRef.current = 0;
		setBinding(nextValue);
	};

	const setTarget = (nextTarget: number) => {
		targetRef.current = nextTarget;
		if (isReducedMotion()) {
			setImmediate(nextTarget);
			if (onSettleRef.current !== undefined) {
				onSettleRef.current(nextTarget);
			}
			return;
		}
		const precision = configRef.current.precision !== undefined ? configRef.current.precision : 0.002;
		if (math.abs(nextTarget - valueRef.current) <= precision && math.abs(velocityRef.current) <= precision * 10) {
			setImmediate(nextTarget);
			if (onSettleRef.current !== undefined) {
				onSettleRef.current(nextTarget);
			}
			return;
		}
		start();
	};

	const impulse = (velocityDelta: number) => {
		if (isReducedMotion()) {
			return;
		}
		velocityRef.current += velocityDelta;
		start();
	};

	useEffect(() => {
		return () => {
			stop();
		};
	}, []);

	const controlRef = useRef<SpringControl | undefined>(undefined);
	if (controlRef.current === undefined) {
		controlRef.current = {
			binding,
			setTarget,
			setImmediate,
			impulse,
		};
	}

	return controlRef.current;
}

/** Declarative spring binding that animates smoothly toward `target`. */
export function useSpring(
	target: number,
	config: SpringConfig = SPRINGS.snappy,
	onSettle?: (value: number) => void,
): React.Binding<number> {
	const control = useSpringControl(target, config, onSettle);

	useEffect(() => {
		control.setTarget(target);
	}, [target]);

	return control.binding;
}
