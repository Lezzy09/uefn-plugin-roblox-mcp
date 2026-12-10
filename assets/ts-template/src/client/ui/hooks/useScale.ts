import { useEffect, useState } from "@rbxts/react";
import { Workspace } from "@rbxts/services";
import { THEME } from "../theme";

export interface ViewportMetrics {
	readonly scale: number;
	readonly size: Vector2;
}

function computeScale(size: Vector2): number {
	if (size.X <= 0 || size.Y <= 0) {
		return 1;
	}
	const ratioX = size.X / THEME.scale.designWidth;
	const ratioY = size.Y / THEME.scale.designHeight;
	// Min side drives scale so phones in both portrait and landscape stay readable.
	return math.clamp(math.min(ratioX, ratioY), THEME.scale.min, THEME.scale.max);
}

function readMetrics(): ViewportMetrics {
	const camera = Workspace.CurrentCamera;
	const size = camera !== undefined ? camera.ViewportSize : new Vector2(THEME.scale.designWidth, THEME.scale.designHeight);
	return { scale: computeScale(size), size };
}

let currentMetrics: ViewportMetrics = readMetrics();
const metricListeners = new Set<(m: ViewportMetrics) => void>();
let camConn: RBXScriptConnection | undefined;
let sizeConn: RBXScriptConnection | undefined;

function notifyIfChanged(): void {
	const nextMetrics = readMetrics();
	if (nextMetrics.scale !== currentMetrics.scale || nextMetrics.size !== currentMetrics.size) {
		currentMetrics = nextMetrics;
		metricListeners.forEach((listener) => listener(currentMetrics));
	}
}

function attachCamera(): void {
	if (sizeConn !== undefined) {
		sizeConn.Disconnect();
		sizeConn = undefined;
	}
	const camera = Workspace.CurrentCamera;
	if (camera !== undefined) {
		sizeConn = camera.GetPropertyChangedSignal("ViewportSize").Connect(notifyIfChanged);
	}
	notifyIfChanged();
}

function ensureListening(): void {
	if (camConn !== undefined) {
		return;
	}
	camConn = Workspace.GetPropertyChangedSignal("CurrentCamera").Connect(attachCamera);
	attachCamera();
}

function maybeStopListening(): void {
	if (metricListeners.size() > 0) {
		return;
	}
	if (sizeConn !== undefined) {
		sizeConn.Disconnect();
		sizeConn = undefined;
	}
	if (camConn !== undefined) {
		camConn.Disconnect();
		camConn = undefined;
	}
}

export function useViewport(): ViewportMetrics {
	const [metrics, setMetrics] = useState<ViewportMetrics>(() => currentMetrics);

	useEffect(() => {
		ensureListening();
		setMetrics(currentMetrics);
		const listener = (nextMetrics: ViewportMetrics) => setMetrics(nextMetrics);
		metricListeners.add(listener);
		return () => {
			metricListeners.delete(listener);
			maybeStopListening();
		};
	}, []);

	return metrics;
}

/** Single UIScale factor derived from the viewport (design at 1280x720, clamped 0.75..1.6). */
export function useScale(): number {
	return useViewport().scale;
}
