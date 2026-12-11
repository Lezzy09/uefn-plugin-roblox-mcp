import { Lighting, Players, RunService, Workspace } from "@rbxts/services";
import { isReducedMotion, shakeCamera } from "../fx/motion";
import {
	acquireAttachment,
	acquireLight,
	addStep,
	FIRE_PALETTE,
	motionDuration,
	paletteColor,
	releaseAttachment,
	releaseLight,
} from "./pool";
import { Palette } from "./types";

const MAX_SHAKE_DISTANCE = 140;
const MAX_SHAKE_INTENSITY = 7.5;
/** Whole-screen effects (tint, FOV, speed lines) are full strength inside NEAR studs and gone past FAR. */
const SCREEN_NEAR = 45;
const SCREEN_FAR = 130;

/**
 * How strongly a whole-screen effect at `at` should show on this screen: 1 close to the camera, 0 far away,
 * so a fight across the map does not flash everyone's screen. Without `at` it is the caster's own: 1.
 */
export function screenWeight(at?: Vector3): number {
	const camera = Workspace.CurrentCamera;
	if (at === undefined || camera === undefined) {
		return 1;
	}
	const dist = camera.CFrame.Position.sub(at).Magnitude;
	const linear = math.clamp(1 - (dist - SCREEN_NEAR) / (SCREEN_FAR - SCREEN_NEAR), 0, 1);
	return linear * linear;
}

/** Strength 0..1. Stronger when the camera is close to `at`. */
export function shake(strength: number, duration: number, at?: Vector3): void {
	if (isReducedMotion() || strength <= 0 || duration <= 0) {
		return;
	}
	let falloff = 1;
	if (at !== undefined) {
		const camera = Workspace.CurrentCamera;
		if (camera !== undefined) {
			const dist = camera.CFrame.Position.sub(at).Magnitude;
			const linear = math.clamp(1 - dist / MAX_SHAKE_DISTANCE, 0, 1);
			falloff = linear * linear;
		}
	}
	if (falloff <= 0.02) {
		return;
	}
	const intensity = math.clamp(strength, 0, 1) * falloff * MAX_SHAKE_INTENSITY;
	shakeCamera(intensity, duration);
}

// ── FOV punch ────────────────────────────────────────────────────────────────

const FOV_BIND_NAME = "VfxFovPunch";
let fovBound = false;
let fovBase = 70;
let fovTargetDegrees = 0;
let fovElapsed = 0;
let fovDuration = 0;

function stopFovPunch(): void {
	if (!fovBound) {
		return;
	}
	fovBound = false;
	RunService.UnbindFromRenderStep(FOV_BIND_NAME);
	const camera = Workspace.CurrentCamera;
	if (camera !== undefined) {
		camera.FieldOfView = fovBase;
	}
}

/** Field of view jumps by `degrees` then springs back. Weaker the farther the camera is from `at`. */
export function fovPunch(degrees: number, duration: number, at?: Vector3): void {
	const weight = screenWeight(at);
	degrees *= weight;
	if (isReducedMotion() || weight < 0.05 || degrees === 0 || duration <= 0) {
		return;
	}
	const camera = Workspace.CurrentCamera;
	if (camera === undefined) {
		return;
	}
	if (!fovBound) {
		fovBase = camera.FieldOfView;
	}
	fovTargetDegrees = math.clamp(degrees, -35, 35);
	fovElapsed = 0;
	fovDuration = math.max(duration, 0.08);

	if (fovBound) {
		return;
	}
	fovBound = true;
	RunService.BindToRenderStep(FOV_BIND_NAME, Enum.RenderPriority.Camera.Value + 2, (rawDt) => {
		const dt = math.min(rawDt, 0.05);
		fovElapsed += dt;
		const cam = Workspace.CurrentCamera;
		if (cam === undefined || isReducedMotion() || fovElapsed >= fovDuration) {
			stopFovPunch();
			return;
		}
		const t = math.clamp(fovElapsed / fovDuration, 0, 1);
		let factor = 0;
		if (t < 0.18) {
			const u = t / 0.18;
			factor = 1 - (1 - u) * (1 - u) * (1 - u);
		} else {
			const u = (t - 0.18) / 0.82;
			// Slight spring overshoot on recovery before settling at 0.
			factor = (1 - u) * (1 - u) * math.cos(u * math.pi * 0.65);
		}
		cam.FieldOfView = math.clamp(fovBase + fovTargetDegrees * factor, 30, 120);
	});
}

// ── Screen tint (ColorCorrection + Bloom) ────────────────────────────────────

let colorCorrection: ColorCorrectionEffect | undefined;
let bloomEffect: BloomEffect | undefined;
let tintStop: (() => void) | undefined;

function getColorCorrection(): ColorCorrectionEffect {
	if (colorCorrection !== undefined && colorCorrection.Parent === Lighting) {
		return colorCorrection;
	}
	const existing = Lighting.FindFirstChild("VfxColorCorrection");
	if (existing !== undefined && existing.IsA("ColorCorrectionEffect")) {
		colorCorrection = existing;
		return existing;
	}
	const cc = new Instance("ColorCorrectionEffect");
	cc.Name = "VfxColorCorrection";
	cc.Enabled = false;
	cc.Parent = Lighting;
	colorCorrection = cc;
	return cc;
}

function getBloomEffect(): BloomEffect {
	if (bloomEffect !== undefined && bloomEffect.Parent === Lighting) {
		return bloomEffect;
	}
	const existing = Lighting.FindFirstChild("VfxBloom");
	if (existing !== undefined && existing.IsA("BloomEffect")) {
		bloomEffect = existing;
		return existing;
	}
	const bloom = new Instance("BloomEffect");
	bloom.Name = "VfxBloom";
	bloom.Enabled = false;
	bloom.Parent = Lighting;
	bloomEffect = bloom;
	return bloom;
}

function resetScreenPostFx(): void {
	if (colorCorrection !== undefined && colorCorrection.Parent !== undefined) {
		colorCorrection.Brightness = 0;
		colorCorrection.Contrast = 0;
		colorCorrection.Saturation = 0;
		colorCorrection.TintColor = Color3.fromRGB(255, 255, 255);
		colorCorrection.Enabled = false;
	}
	if (bloomEffect !== undefined && bloomEffect.Parent !== undefined) {
		bloomEffect.Intensity = 0;
		bloomEffect.Enabled = false;
	}
}

/** Whole screen tint: flash white/orange, or darken before a big hit. Weaker the farther from `at`. */
export function screenTint(kind: "flash" | "darken", duration: number, palette?: Palette, at?: Vector3): void {
	const weight = screenWeight(at);
	if (isReducedMotion() || weight < 0.05 || duration <= 0) {
		return;
	}
	if (tintStop !== undefined) {
		tintStop();
		tintStop = undefined;
	}

	const cc = getColorCorrection();
	const bloom = getBloomEffect();
	cc.Enabled = true;

	const white = Color3.fromRGB(255, 255, 255);
	const rawTint =
		kind === "flash"
			? paletteColor(palette, 0, FIRE_PALETTE).Lerp(white, 0.35)
			: palette !== undefined && palette.size() > 0
				? paletteColor(palette, palette.size() - 1, FIRE_PALETTE).Lerp(Color3.fromRGB(165, 150, 175), 0.55)
				: Color3.fromRGB(185, 175, 200);

	if (kind === "flash") {
		bloom.Enabled = true;
		bloom.Threshold = 0.78;
		bloom.Size = 34;
	} else {
		bloom.Enabled = false;
	}

	const total = math.max(duration, 0.06);
	let elapsed = 0;

	tintStop = addStep((dt) => {
		elapsed += dt;
		if (elapsed >= total || isReducedMotion()) {
			resetScreenPostFx();
			tintStop = undefined;
			return false;
		}
		const t = math.clamp(elapsed / total, 0, 1);
		if (kind === "flash") {
			const amp = (t < 0.12 ? t / 0.12 : (1 - (t - 0.12) / 0.88) ** 2) * weight;
			cc.Brightness = 0.52 * amp;
			cc.Contrast = 0.34 * amp;
			cc.Saturation = 0.22 * amp;
			cc.TintColor = white.Lerp(rawTint, amp);
			bloom.Intensity = 1.55 * amp;
		} else {
			let amp = 1;
			if (t < 0.14) {
				amp = t / 0.14;
			} else if (t > 0.72) {
				const u = (t - 0.72) / 0.28;
				amp = 1 - u * u;
			}
			amp *= weight;
			cc.Brightness = -0.16 * amp;
			cc.Contrast = 0.28 * amp;
			cc.Saturation = 0.14 * amp;
			cc.TintColor = white.Lerp(rawTint, amp * 0.4);
		}
		return true;
	});
}

// ── Anime radial speed lines ─────────────────────────────────────────────────

interface SpeedLineSlot {
	frame: Frame;
	angle: number;
	baseRadius: number;
	baseLength: number;
	baseThickness: number;
}

const SPEED_LINE_COUNT = 28;
let speedGui: ScreenGui | undefined;
let speedContainer: Frame | undefined;
const speedSlots: Array<SpeedLineSlot> = [];
let speedStop: (() => void) | undefined;
let speedTimeLeft = 0;
let speedTotalDuration = 0;
let speedFlickerAccum = 0;

function ensureSpeedGui(): Frame | undefined {
	if (speedContainer !== undefined && speedContainer.Parent !== undefined) {
		return speedContainer;
	}
	const localPlayer = Players.LocalPlayer;
	if (localPlayer === undefined) {
		return undefined;
	}
	const playerGui = localPlayer.FindFirstChildOfClass("PlayerGui");
	if (playerGui === undefined) {
		return undefined;
	}

	const gui = new Instance("ScreenGui");
	gui.Name = "VfxSpeedLines";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.ScreenInsets = Enum.ScreenInsets.None;
	gui.DisplayOrder = 48;
	gui.Parent = playerGui;
	speedGui = gui;

	const container = new Instance("Frame");
	container.Name = "Lines";
	container.Size = UDim2.fromScale(1, 1);
	container.BackgroundTransparency = 1;
	container.ClipsDescendants = true;
	container.Visible = false;
	container.Parent = gui;
	speedContainer = container;

	speedSlots.clear();
	for (let i = 0; i < SPEED_LINE_COUNT; i += 1) {
		const angle = (i / SPEED_LINE_COUNT) * math.pi * 2 + (math.random() - 0.5) * 0.12;
		const line = new Instance("Frame");
		line.Name = `Line_${i}`;
		line.AnchorPoint = new Vector2(0.5, 0.5);
		line.BackgroundColor3 = Color3.fromRGB(255, 246, 224);
		line.BorderSizePixel = 0;
		line.Rotation = math.deg(angle);

		const grad = new Instance("UIGradient");
		grad.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 1),
			new NumberSequenceKeypoint(0.32, 0.25),
			new NumberSequenceKeypoint(0.85, 0),
			new NumberSequenceKeypoint(1, 0),
		]);
		grad.Parent = line;
		line.Parent = container;

		speedSlots.push({
			frame: line,
			angle,
			baseRadius: 0.48 + math.random() * 0.1,
			baseLength: 0.26 + math.random() * 0.16,
			baseThickness: 2 + math.random() * 3.5,
		});
	}
	return container;
}

function layoutSpeedLines(alpha: number): void {
	const camera = Workspace.CurrentCamera;
	const viewport = camera !== undefined ? camera.ViewportSize : new Vector2(1280, 720);
	const diag = math.sqrt(viewport.X * viewport.X + viewport.Y * viewport.Y);
	const cx = viewport.X * 0.5;
	const cy = viewport.Y * 0.5;
	const baseTrans = math.clamp(1 - alpha, 0, 1);

	for (const slot of speedSlots) {
		const radialJitter = (math.random() - 0.5) * 0.07;
		const r = (slot.baseRadius + radialJitter) * diag * 0.55;
		const len = slot.baseLength * diag * (0.85 + math.random() * 0.3);
		const thick = slot.baseThickness * (0.7 + math.random() * 0.65);

		const px = cx + math.cos(slot.angle) * r;
		const py = cy + math.sin(slot.angle) * r;
		slot.frame.Position = UDim2.fromOffset(px, py);
		slot.frame.Size = UDim2.fromOffset(len, thick);
		slot.frame.BackgroundTransparency = math.clamp(baseTrans + math.random() * 0.25, 0, 1);
	}
}

/** Anime speed lines from the screen edges for `duration` seconds; only when the camera is close to `at`. */
export function speedLines(duration: number, at?: Vector3): void {
	if (isReducedMotion() || screenWeight(at) < 0.5 || duration <= 0) {
		return;
	}
	const container = ensureSpeedGui();
	if (container === undefined) {
		return;
	}
	speedTimeLeft = math.max(speedTimeLeft, duration);
	speedTotalDuration = math.max(speedTotalDuration, duration);
	speedFlickerAccum = 1;
	container.Visible = true;

	if (speedStop !== undefined) {
		return;
	}
	speedStop = addStep((dt) => {
		speedTimeLeft -= dt;
		if (speedTimeLeft <= 0 || isReducedMotion() || speedGui === undefined || speedContainer === undefined) {
			if (speedContainer !== undefined) {
				speedContainer.Visible = false;
			}
			speedTimeLeft = 0;
			speedTotalDuration = 0;
			speedStop = undefined;
			return false;
		}
		speedFlickerAccum += dt;
		if (speedFlickerAccum >= 0.04) {
			speedFlickerAccum = 0;
			const fade = math.clamp(speedTimeLeft / math.min(0.18, speedTotalDuration), 0, 1);
			layoutSpeedLines(fade);
		}
		return true;
	});
}

// ── World light pulse ────────────────────────────────────────────────────────

/** A short burst of bright light at a point (PointLight), lighting the scene around. */
export function lightPulse(at: Vector3, range: number, duration: number, palette?: Palette): void {
	if (duration <= 0 || range <= 0) {
		return;
	}
	const total = math.max(motionDuration(duration), 0.06);
	const peakBrightness = isReducedMotion() ? 3.2 : 6.2;

	const att = acquireAttachment();
	att.WorldPosition = at;

	const light = acquireLight();
	light.Color = paletteColor(palette, 0, FIRE_PALETTE).Lerp(paletteColor(palette, 1, FIRE_PALETTE), 0.35);
	light.Range = math.clamp(range, 4, 60);
	light.Brightness = peakBrightness;
	light.Parent = att;

	let elapsed = 0;
	addStep((dt) => {
		elapsed += dt;
		if (elapsed >= total) {
			releaseLight(light);
			releaseAttachment(att);
			return false;
		}
		const t = math.clamp(elapsed / total, 0, 1);
		const decay = t < 0.1 ? 0.65 + (t / 0.1) * 0.35 : (1 - (t - 0.1) / 0.9) ** 2;
		light.Brightness = peakBrightness * decay;
		return true;
	});
}
