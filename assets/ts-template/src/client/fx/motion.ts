import { GuiService, RunService, TweenService, Workspace } from "@rbxts/services";
import { THEME } from "../ui/theme";
import { playSfx } from "./sfx";

export interface SpringConfig {
	readonly stiffness: number;
	readonly damping: number;
	readonly precision?: number;
}

export const SPRINGS = {
	snappy: { stiffness: 320, damping: 26, precision: 0.002 } satisfies SpringConfig,
	bouncy: { stiffness: 280, damping: 17, precision: 0.002 } satisfies SpringConfig,
	gentle: { stiffness: 180, damping: 22, precision: 0.002 } satisfies SpringConfig,
	press: { stiffness: 520, damping: 32, precision: 0.002 } satisfies SpringConfig,
} as const;

let motionEnabled = true;
const motionListeners = new Set<() => void>();

export function isReducedMotion(): boolean {
	return GuiService.ReducedMotionEnabled || !motionEnabled;
}

export function setMotionPreference(enabled: boolean): void {
	if (motionEnabled === enabled) {
		return;
	}
	motionEnabled = enabled;
	motionListeners.forEach((listener) => listener());
}

export function subscribeReducedMotion(listener: () => void): () => void {
	motionListeners.add(listener);
	const propConn = GuiService.GetPropertyChangedSignal("ReducedMotionEnabled").Connect(() => {
		listener();
	});
	return () => {
		motionListeners.delete(listener);
		propConn.Disconnect();
	};
}

/** Substepped spring integrator so lag spikes never blow up the simulation. */
export function stepSpring(
	value: number,
	velocity: number,
	target: number,
	config: SpringConfig,
	dt: number,
): LuaTuple<[number, number, boolean]> {
	const precision = config.precision !== undefined ? config.precision : 0.002;
	let remaining = math.min(dt, 0.05);
	let x = value;
	let v = velocity;

	while (remaining > 0) {
		const step = math.min(remaining, 1 / 120);
		remaining -= step;
		const force = (target - x) * config.stiffness;
		const damper = -v * config.damping;
		v += (force + damper) * step;
		x += v * step;
	}

	const settled = math.abs(target - x) <= precision && math.abs(v) <= precision * 10;
	if (settled) {
		return $tuple(target, 0, true);
	}
	return $tuple(x, v, false);
}

/** Reduced-motion aware Tween helper. Returns a cancel function. */
export function tweenInstance<T extends Instance>(
	instance: T,
	info: TweenInfo,
	goals: Partial<ExtractMembers<T, Tweenable>>,
): () => void {
	if (isReducedMotion()) {
		for (const [prop, val] of pairs(goals)) {
			pcall(() => {
				(instance as unknown as Record<string, unknown>)[prop as string] = val;
			});
		}
		return () => {};
	}
	const tw = TweenService.Create(instance, info, goals);
	tw.Play();
	return () => {
		tw.Cancel();
	};
}

// --- Camera shake (bound only while shaking) ---
const SHAKE_BIND_NAME = "CoinRushCameraShake";
let shakeTimeLeft = 0;
let shakeDuration = 0;
let shakeIntensity = 0;
let shakeBound = false;

function unbindCameraShake(): void {
	if (shakeBound) {
		shakeBound = false;
		RunService.UnbindFromRenderStep(SHAKE_BIND_NAME);
	}
}

export function shakeCamera(intensity: number, duration: number): void {
	if (isReducedMotion() || intensity <= 0 || duration <= 0) {
		return;
	}
	shakeIntensity = math.max(shakeIntensity, intensity);
	shakeDuration = math.max(duration, 0.05);
	shakeTimeLeft = math.max(shakeTimeLeft, duration);

	if (shakeBound) {
		return;
	}
	shakeBound = true;
	RunService.BindToRenderStep(SHAKE_BIND_NAME, Enum.RenderPriority.Camera.Value + 1, (dt) => {
		shakeTimeLeft -= dt;
		if (shakeTimeLeft <= 0 || isReducedMotion()) {
			shakeIntensity = 0;
			shakeTimeLeft = 0;
			unbindCameraShake();
			return;
		}
		const camera = Workspace.CurrentCamera;
		if (camera === undefined) {
			return;
		}
		const progress = math.clamp(shakeTimeLeft / shakeDuration, 0, 1);
		const mag = shakeIntensity * progress * progress;
		const rx = (math.random() * 2 - 1) * mag * 0.012;
		const ry = (math.random() * 2 - 1) * mag * 0.012;
		const ox = (math.random() * 2 - 1) * mag * 0.12;
		const oy = (math.random() * 2 - 1) * mag * 0.12;
		camera.CFrame = camera.CFrame.mul(new CFrame(ox, oy, 0).mul(CFrame.Angles(rx, ry, 0)));
	});
}

// --- Coin pickup streak + pooled FX (capped at 24 simultaneous objects) ---
const MAX_FX_OBJECTS = 24;

interface PopupItem {
	kind: "popup";
	active: boolean;
	age: number;
	duration: number;
	startX: number;
	startY: number;
	label: TextLabel;
	stroke: UIStroke;
	scale: UIScale;
}

interface FlyingCoinItem {
	kind: "coin";
	active: boolean;
	age: number;
	delay: number;
	duration: number;
	startX: number;
	startY: number;
	ctrlX: number;
	ctrlY: number;
	endX: number;
	endY: number;
	notified: boolean;
	onArrive?: () => void;
	frame: Frame;
	scale: UIScale;
}

type FxItem = PopupItem | FlyingCoinItem;

let fxGui: ScreenGui | undefined;
const fxPool: Array<FxItem> = [];
let fxStepConn: RBXScriptConnection | undefined;
let targetPosProvider: (() => Vector2 | undefined) | undefined;

let streakCount = 0;
let lastCoinTime = 0;

function activeFxCount(): number {
	let count = 0;
	for (const item of fxPool) {
		if (item.active) {
			count += 1;
		}
	}
	return count;
}

function recycleOldest(): void {
	let oldest: FxItem | undefined;
	for (const item of fxPool) {
		if (item.active && (oldest === undefined || item.age > oldest.age)) {
			oldest = item;
		}
	}
	if (oldest !== undefined) {
		oldest.active = false;
		if (oldest.kind === "popup") {
			oldest.label.Visible = false;
		} else {
			oldest.frame.Visible = false;
			oldest.onArrive = undefined;
		}
	}
}

function createPopupObject(parent: ScreenGui): PopupItem {
	const label = new Instance("TextLabel");
	label.Name = "CoinPopup";
	label.BackgroundTransparency = 1;
	label.AnchorPoint = new Vector2(0.5, 0.5);
	label.Size = UDim2.fromOffset(110, 40);
	label.FontFace = THEME.fonts.display;
	label.TextSize = 28;
	label.TextColor3 = THEME.colors.sun;
	label.Visible = false;
	label.ZIndex = 4;

	const stroke = new Instance("UIStroke");
	stroke.Color = THEME.colors.ink;
	stroke.Thickness = THEME.stroke.thick;
	stroke.LineJoinMode = Enum.LineJoinMode.Round;
	stroke.Parent = label;

	const scale = new Instance("UIScale");
	scale.Scale = 1;
	scale.Parent = label;

	label.Parent = parent;
	return {
		kind: "popup",
		active: false,
		age: 0,
		duration: 0.65,
		startX: 0,
		startY: 0,
		label,
		stroke,
		scale,
	};
}

function createFlyingCoinObject(parent: ScreenGui): FlyingCoinItem {
	const frame = new Instance("Frame");
	frame.Name = "FlyingCoin";
	frame.AnchorPoint = new Vector2(0.5, 0.5);
	frame.Size = UDim2.fromOffset(22, 22);
	frame.BackgroundColor3 = THEME.colors.sun;
	frame.BorderSizePixel = 0;
	frame.Visible = false;
	frame.ZIndex = 3;

	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(1, 0);
	corner.Parent = frame;

	const grad = new Instance("UIGradient");
	grad.Rotation = 90;
	grad.Color = new ColorSequence(THEME.colors.coinLight, THEME.colors.coinDeep);
	grad.Parent = frame;

	const stroke = new Instance("UIStroke");
	stroke.Color = THEME.colors.ink;
	stroke.Thickness = 2.5;
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	stroke.Parent = frame;

	const shine = new Instance("Frame");
	shine.AnchorPoint = new Vector2(0.5, 0.5);
	shine.Position = UDim2.fromScale(0.5, 0.5);
	shine.Size = UDim2.fromOffset(5, 10);
	shine.BackgroundColor3 = THEME.colors.coinRim;
	shine.BorderSizePixel = 0;
	shine.Parent = frame;

	const shineCorner = new Instance("UICorner");
	shineCorner.CornerRadius = new UDim(1, 0);
	shineCorner.Parent = shine;

	const scale = new Instance("UIScale");
	scale.Scale = 1;
	scale.Parent = frame;

	frame.Parent = parent;
	return {
		kind: "coin",
		active: false,
		age: 0,
		delay: 0,
		duration: 0.5,
		startX: 0,
		startY: 0,
		ctrlX: 0,
		ctrlY: 0,
		endX: 0,
		endY: 0,
		notified: false,
		frame,
		scale,
	};
}

function acquirePopup(): PopupItem | undefined {
	if (fxGui === undefined) {
		return undefined;
	}
	for (const item of fxPool) {
		if (item.kind === "popup" && !item.active) {
			return item;
		}
	}
	if (fxPool.size() >= MAX_FX_OBJECTS) {
		// Try recycling an active popup first, otherwise replace oldest inactive or active item.
		for (const item of fxPool) {
			if (item.kind === "popup") {
				item.active = false;
				item.label.Visible = false;
				return item;
			}
		}
		recycleOldest();
		return undefined;
	}
	const created = createPopupObject(fxGui);
	fxPool.push(created);
	return created;
}

function acquireFlyingCoin(): FlyingCoinItem | undefined {
	if (fxGui === undefined) {
		return undefined;
	}
	for (const item of fxPool) {
		if (item.kind === "coin" && !item.active) {
			return item;
		}
	}
	if (fxPool.size() >= MAX_FX_OBJECTS) {
		let oldestCoin: FlyingCoinItem | undefined;
		for (const item of fxPool) {
			if (item.kind === "coin" && (oldestCoin === undefined || item.age > oldestCoin.age)) {
				oldestCoin = item;
			}
		}
		if (oldestCoin !== undefined) {
			oldestCoin.active = false;
			oldestCoin.frame.Visible = false;
			oldestCoin.onArrive = undefined;
			return oldestCoin;
		}
		return undefined;
	}
	const created = createFlyingCoinObject(fxGui);
	fxPool.push(created);
	return created;
}

function ensureFxStepper(): void {
	if (fxStepConn !== undefined) {
		return;
	}
	fxStepConn = RunService.RenderStepped.Connect((dt) => {
		const stepDt = math.min(dt, 0.05);
		let anyActive = false;

		for (const item of fxPool) {
			if (!item.active) {
				continue;
			}
			item.age += stepDt;

			if (item.kind === "popup") {
				const t = math.clamp(item.age / item.duration, 0, 1);
				if (t >= 1) {
					item.active = false;
					item.label.Visible = false;
					continue;
				}
				anyActive = true;
				// Pop in quickly, drift up, fade on the last 35%.
				const easeOut = 1 - (1 - t) * (1 - t);
				const rise = isReducedMotion() ? 12 * easeOut : 46 * easeOut;
				item.label.Position = UDim2.fromOffset(item.startX, item.startY - rise);
				const popScale = t < 0.2 ? 0.75 + (t / 0.2) * 0.4 : 1.15 - ((t - 0.2) / 0.8) * 0.18;
				item.scale.Scale = isReducedMotion() ? 1 : popScale;
				const fade = t > 0.65 ? (t - 0.65) / 0.35 : 0;
				item.label.TextTransparency = fade;
				item.stroke.Transparency = fade;
			} else {
				const elapsed = item.age - item.delay;
				if (elapsed < 0) {
					anyActive = true;
					item.frame.Visible = false;
					continue;
				}
				const t = math.clamp(elapsed / item.duration, 0, 1);
				if (t >= 1) {
					item.active = false;
					item.frame.Visible = false;
					if (!item.notified) {
						item.notified = true;
						const cb = item.onArrive;
						item.onArrive = undefined;
						if (cb !== undefined) {
							cb();
						}
					}
					continue;
				}
				anyActive = true;
				item.frame.Visible = true;
				// Refresh target endpoint if counter moved.
				const liveTarget = targetPosProvider !== undefined ? targetPosProvider() : undefined;
				if (liveTarget !== undefined) {
					item.endX = liveTarget.X;
					item.endY = liveTarget.Y;
				}
				// Ease-in-out cubic along a quadratic Bezier arc.
				const u = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
				const inv = 1 - u;
				const x = inv * inv * item.startX + 2 * inv * u * item.ctrlX + u * u * item.endX;
				const y = inv * inv * item.startY + 2 * inv * u * item.ctrlY + u * u * item.endY;
				item.frame.Position = UDim2.fromOffset(x, y);
				item.frame.Rotation = u * 220;
				item.scale.Scale = t < 0.15 ? 0.6 + (t / 0.15) * 0.5 : 1.1 - t * 0.25;
			}
		}

		if (!anyActive && fxStepConn !== undefined) {
			fxStepConn.Disconnect();
			fxStepConn = undefined;
		}
	});
}

export function initCoinFx(playerGui: PlayerGui): void {
	if (fxGui !== undefined) {
		return;
	}
	const gui = new Instance("ScreenGui");
	gui.Name = "CoinRushFX";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.ScreenInsets = Enum.ScreenInsets.None;
	gui.DisplayOrder = THEME.layers.fx;
	gui.Parent = playerGui;
	fxGui = gui;
}

export function setCoinTargetProvider(provider: () => Vector2 | undefined): void {
	targetPosProvider = provider;
}

export function triggerCoinFx(worldPosition: Vector3, amount: number, onCoinArrive?: () => void): void {
	const now = os.clock();
	if (now - lastCoinTime <= THEME.durations.streakWindow) {
		streakCount = math.min(streakCount + 1, 14);
	} else {
		streakCount = 0;
	}
	lastCoinTime = now;

	// Rising pitch on quick pickup streaks.
	const streakPitch = 1.6 * (1 + streakCount * 0.04);
	playSfx("coin", { pitch: streakPitch });

	if (fxGui === undefined) {
		if (onCoinArrive !== undefined) {
			onCoinArrive();
		}
		return;
	}

	const camera = Workspace.CurrentCamera;
	let originX = 640;
	let originY = 360;
	let showPopup = false;

	if (camera !== undefined) {
		const [projected, onScreen] = camera.WorldToViewportPoint(worldPosition);
		if (onScreen && projected.Z > 0) {
			originX = projected.X;
			originY = projected.Y;
			showPopup = true;
		} else {
			originX = camera.ViewportSize.X * 0.5;
			originY = camera.ViewportSize.Y * 0.55;
		}
	}

	if (showPopup) {
		const popup = acquirePopup();
		if (popup !== undefined) {
			popup.active = true;
			popup.age = 0;
			popup.duration = isReducedMotion() ? 0.45 : 0.65;
			popup.startX = originX;
			popup.startY = originY - 12;
			popup.label.Text = `+${math.floor(amount)}`;
			popup.label.Position = UDim2.fromOffset(popup.startX, popup.startY);
			popup.label.TextTransparency = 0;
			popup.stroke.Transparency = 0;
			popup.scale.Scale = 1;
			popup.label.Visible = true;
		}
	}

	if (isReducedMotion()) {
		if (onCoinArrive !== undefined) {
			onCoinArrive();
		}
		if (activeFxCount() > 0) {
			ensureFxStepper();
		}
		return;
	}

	// Subtle celebratory shake on pickup.
	shakeCamera(0.45, 0.12);

	// 4 to 6 little coins arc from the pickup point to the HUD coin counter.
	const target = targetPosProvider !== undefined ? targetPosProvider() : new Vector2(260, 68);
	const dest = target !== undefined ? target : new Vector2(260, 68);
	const count = math.clamp(4 + math.min(math.floor(amount / 3), 2), 4, 6);

	let notifiedAssigned = false;
	for (let i = 0; i < count; i += 1) {
		const coin = acquireFlyingCoin();
		if (coin === undefined) {
			break;
		}
		const spreadAngle = (i / count) * math.pi * 2 + (math.random() - 0.5) * 0.5;
		const spreadDist = 28 + math.random() * 34;
		const midX = (originX + dest.X) * 0.5 + math.cos(spreadAngle) * spreadDist * 2.2;
		const midY = math.min(originY, dest.Y) - 45 - math.random() * 55;

		coin.active = true;
		coin.age = 0;
		coin.delay = i * 0.035;
		coin.duration = 0.42 + math.random() * 0.1;
		coin.startX = originX + math.cos(spreadAngle) * 14;
		coin.startY = originY + math.sin(spreadAngle) * 14;
		coin.ctrlX = midX;
		coin.ctrlY = midY;
		coin.endX = dest.X;
		coin.endY = dest.Y;
		coin.notified = false;
		if (!notifiedAssigned && onCoinArrive !== undefined) {
			notifiedAssigned = true;
			coin.onArrive = onCoinArrive;
		} else {
			coin.onArrive = undefined;
		}
		coin.frame.Position = UDim2.fromOffset(coin.startX, coin.startY);
		coin.frame.Visible = false;
	}

	if (!notifiedAssigned && onCoinArrive !== undefined) {
		onCoinArrive();
	}

	if (activeFxCount() > 0) {
		ensureFxStepper();
	}
}
