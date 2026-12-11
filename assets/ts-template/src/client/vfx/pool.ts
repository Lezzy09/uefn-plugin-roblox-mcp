import { RunService, UserInputService, Workspace } from "@rbxts/services";
import { isReducedMotion } from "../fx/motion";
import { Budget, Palette } from "./types";

export const BUDGET: Budget = {
	maxParts: 140,
	maxEmitters: 32,
	maxBeams: 96,
	maxSprites: 160,
};

export const TEXTURES = {
	fire: "rbxasset://textures/particles/fire_main.dds",
	fireSparks: "rbxasset://textures/particles/fire_sparks_main.dds",
	sparkles: "rbxasset://textures/particles/sparkles_main.dds",
	smoke: "rbxasset://textures/particles/smoke_main.dds",
	explosionCore: "rbxasset://textures/particles/explosion01_core_main.dds",
	explosionShockwave: "rbxasset://textures/particles/explosion01_shockwave_main.dds",
	explosionSmoke: "rbxasset://textures/particles/explosion01_smoke_main.dds",
	explosionImplosion: "rbxasset://textures/particles/explosion01_implosion_main.dds",
	forcefieldGlow: "rbxasset://textures/particles/forcefield_glow_main.dds",
	forcefieldVortex: "rbxasset://textures/particles/forcefield_vortex_main.dds",
	glow: "rbxasset://textures/glow.png",
	sparkle: "rbxasset://textures/sparkle.png",
	whiteCircle: "rbxasset://textures/whiteCircle.png",
} as const;

export const FIRE_PALETTE: Palette = ["#FFF7D6", "#FFAE1A", "#E63512"];
export const ELECTRIC_PALETTE: Palette = ["#FFFFFF", "#FFE27A", "#FF8C24"];
export const SMOKE_PALETTE: Palette = ["#3A2622", "#1F1617", "#0F0C0E"];
export const DUST_PALETTE: Palette = ["#A0866E", "#6B5747", "#3D3129"];

const PARKED_CF = new CFrame(0, -10000, 0);
const MAX_POOL_PARTS = 128;
const MAX_POOL_WEDGES = 48;
const MAX_POOL_ATTACHMENTS = 128;
const MAX_POOL_EMITTERS = 48;
const MAX_POOL_BEAMS = 64;
const MAX_POOL_LIGHTS = 16;

let vfxFolder: Folder | undefined;
let vfxAnchor: Part | undefined;

export function getVfxFolder(): Folder {
	if (vfxFolder !== undefined && vfxFolder.Parent !== undefined) {
		return vfxFolder;
	}
	const existing = Workspace.FindFirstChild("VFX");
	if (existing !== undefined && existing.IsA("Folder")) {
		vfxFolder = existing;
		return existing;
	}
	const folder = new Instance("Folder");
	folder.Name = "VFX";
	folder.Parent = Workspace;
	vfxFolder = folder;
	return folder;
}

export function getVfxAnchor(): Part {
	const folder = getVfxFolder();
	if (vfxAnchor !== undefined && vfxAnchor.Parent === folder) {
		return vfxAnchor;
	}
	const anchor = new Instance("Part");
	anchor.Name = "VFXAnchor";
	anchor.Size = Vector3.one;
	anchor.CFrame = CFrame.identity;
	anchor.Anchored = true;
	anchor.CanCollide = false;
	anchor.CanTouch = false;
	anchor.CanQuery = false;
	anchor.CastShadow = false;
	anchor.Transparency = 1;
	anchor.Parent = folder;
	vfxAnchor = anchor;
	return anchor;
}

// ── Colour & motion helpers ──────────────────────────────────────────────────

function parseHex(hex: string, fallback: Color3): Color3 {
	if (hex.size() === 0) {
		return fallback;
	}
	const [ok, result] = pcall(() => Color3.fromHex(hex));
	if (ok) {
		return result;
	}
	return fallback;
}

export function paletteColor(palette: Palette | undefined, index: number, fallback: Palette): Color3 {
	const source = palette !== undefined && palette.size() > 0 ? palette : fallback;
	const clamped = math.clamp(index, 0, source.size() - 1);
	const fallbackHex = fallback[math.clamp(index, 0, fallback.size() - 1)];
	return parseHex(source[clamped], Color3.fromHex(fallbackHex));
}

/** Stepped 3-band ColorSequence for flat cel-shaded anime look rather than muddy gradients. */
export function celColorSequence(palette: Palette | undefined, fallback: Palette): ColorSequence {
	const c0 = paletteColor(palette, 0, fallback);
	const c1 = paletteColor(palette, 1, fallback);
	const c2 = paletteColor(palette, 2, fallback);
	return new ColorSequence([
		new ColorSequenceKeypoint(0, c0),
		new ColorSequenceKeypoint(0.22, c0),
		new ColorSequenceKeypoint(0.27, c1),
		new ColorSequenceKeypoint(0.64, c1),
		new ColorSequenceKeypoint(0.7, c2),
		new ColorSequenceKeypoint(1, c2),
	]);
}

export function motionDuration(seconds: number): number {
	return isReducedMotion() ? seconds * 0.55 : seconds;
}

// ── Level of detail ──────────────────────────────────────────────────────────

/** Full detail up to NEAR studs from the camera, falling to MIN_DETAIL at FAR, nothing past CULL. */
const LOD_NEAR = 70;
const LOD_FAR = 280;
const LOD_CULL = 650;
const MIN_DETAIL = 0.3;

let deviceDetail: number | undefined;
let deviceCheckedAt = -math.huge;

/** 1 on a good PC, less on phones and low graphics settings. Rechecked every few seconds (the player can change it). */
function getDeviceDetail(): number {
	const now = os.clock();
	if (deviceDetail !== undefined && now - deviceCheckedAt < 5) {
		return deviceDetail;
	}
	deviceCheckedAt = now;
	let detail = 1;
	const [ok, level] = pcall(() => UserSettings().GetService("UserGameSettings").SavedQualityLevel.Value);
	if (ok && level > 0) {
		detail = 0.4 + level * 0.06; // quality 1..10 -> 0.46..1
	}
	if (UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled) {
		detail *= 0.7;
	}
	deviceDetail = math.clamp(detail, MIN_DETAIL, 1);
	return deviceDetail;
}

/** How much of an effect at `at` is worth drawing: 0 (too far to see) to 1. */
export function detailAt(at?: Vector3): number {
	let detail = getDeviceDetail();
	const camera = Workspace.CurrentCamera;
	if (at !== undefined && camera !== undefined) {
		const dist = camera.CFrame.Position.sub(at).Magnitude;
		if (dist > LOD_CULL) {
			return 0;
		}
		detail *= math.clamp(1 - ((dist - LOD_NEAR) / (LOD_FAR - LOD_NEAR)) * (1 - MIN_DETAIL), MIN_DETAIL, 1);
	}
	return detail;
}

/** Scales a count by reduced motion and, with `at`, by distance and device. Never below 1 unless it was 0. */
export function motionCount(count: number, at?: Vector3): number {
	if (count <= 0) {
		return 0;
	}
	const scaled = (isReducedMotion() ? count * 0.5 : count) * detailAt(at);
	return math.max(1, math.floor(scaled + 0.5));
}

export function safeLookAt(origin: Vector3, target: Vector3): CFrame {
	const delta = target.sub(origin);
	if (delta.Magnitude < 0.0001) {
		return new CFrame(origin);
	}
	const dir = delta.Unit;
	if (math.abs(dir.Y) > 0.99) {
		return CFrame.lookAt(origin, target, new Vector3(1, 0, 0));
	}
	return CFrame.lookAt(origin, target);
}

// ── Budget tracker (oldest-first eviction) ───────────────────────────────────

export interface EffectCost {
	parts?: number;
	emitters?: number;
	beams?: number;
	sprites?: number;
}

export interface EffectHandle {
	isAlive(): boolean;
	release(evicted?: boolean): void;
}

interface TrackedEffect {
	parts: number;
	emitters: number;
	beams: number;
	sprites: number;
	alive: boolean;
	onCleanup: (evicted: boolean) => void;
}

let activeParts = 0;
let activeEmitters = 0;
let activeBeams = 0;
let activeSprites = 0;
const activeEffects: Array<TrackedEffect> = [];

function removeEffect(entry: TrackedEffect, evicted: boolean): void {
	if (!entry.alive) {
		return;
	}
	entry.alive = false;
	activeParts = math.max(0, activeParts - entry.parts);
	activeEmitters = math.max(0, activeEmitters - entry.emitters);
	activeBeams = math.max(0, activeBeams - entry.beams);
	activeSprites = math.max(0, activeSprites - entry.sprites);
	const idx = activeEffects.indexOf(entry);
	if (idx >= 0) {
		activeEffects.remove(idx);
	}
	entry.onCleanup(evicted);
}

export function registerEffect(cost: EffectCost, onCleanup: (evicted: boolean) => void): EffectHandle {
	const needParts = cost.parts !== undefined ? cost.parts : 0;
	const needEmitters = cost.emitters !== undefined ? cost.emitters : 0;
	const needBeams = cost.beams !== undefined ? cost.beams : 0;
	const needSprites = cost.sprites !== undefined ? cost.sprites : 0;

	// Evict oldest first, but only effects that free what is missing: a bolt must not wipe out a dome.
	for (;;) {
		const overParts = activeParts + needParts > BUDGET.maxParts;
		const overEmitters = activeEmitters + needEmitters > BUDGET.maxEmitters;
		const overBeams = activeBeams + needBeams > BUDGET.maxBeams;
		const overSprites = activeSprites + needSprites > BUDGET.maxSprites;
		if (!overParts && !overEmitters && !overBeams && !overSprites) {
			break;
		}
		const victim = activeEffects.find(
			(e) =>
				(overParts && e.parts > 0) ||
				(overEmitters && e.emitters > 0) ||
				(overBeams && e.beams > 0) ||
				(overSprites && e.sprites > 0),
		);
		if (victim === undefined) {
			break;
		}
		removeEffect(victim, true);
	}

	const entry: TrackedEffect = {
		parts: needParts,
		emitters: needEmitters,
		beams: needBeams,
		sprites: needSprites,
		alive: true,
		onCleanup,
	};
	activeParts += needParts;
	activeEmitters += needEmitters;
	activeBeams += needBeams;
	activeSprites += needSprites;
	activeEffects.push(entry);

	return {
		isAlive(): boolean {
			return entry.alive;
		},
		release(evicted?: boolean): void {
			removeEffect(entry, evicted === true);
		},
	};
}

// ── Instance pools ───────────────────────────────────────────────────────────

const partPool: Array<Part> = [];
const wedgePool: Array<WedgePart> = [];
const attachmentPool: Array<Attachment> = [];
const emitterPool: Array<ParticleEmitter> = [];
const beamPool: Array<Beam> = [];
const lightPool: Array<PointLight> = [];

export function acquirePart(shape: Enum.PartType): Part {
	const folder = getVfxFolder();
	let part = partPool.pop();
	if (part === undefined || part.Parent === undefined) {
		part = new Instance("Part");
		part.Name = "VfxPart";
		part.TopSurface = Enum.SurfaceType.Smooth;
		part.BottomSurface = Enum.SurfaceType.Smooth;
		part.Parent = folder;
	}
	part.Shape = shape;
	part.Anchored = true;
	part.CanCollide = false;
	part.CanTouch = false;
	part.CanQuery = false;
	part.CastShadow = false;
	part.Massless = true;
	part.Material = Enum.Material.Neon;
	part.Transparency = 0;
	part.Reflectance = 0;
	part.Size = Vector3.one;
	part.AssemblyLinearVelocity = Vector3.zero;
	part.AssemblyAngularVelocity = Vector3.zero;
	return part;
}

export function releasePart(part: Part): void {
	if (part.Parent === undefined) {
		return;
	}
	part.Anchored = true;
	part.CanCollide = false;
	part.CanTouch = false;
	part.CanQuery = false;
	part.Transparency = 1;
	part.AssemblyLinearVelocity = Vector3.zero;
	part.AssemblyAngularVelocity = Vector3.zero;
	part.CFrame = PARKED_CF;
	part.Parent = getVfxFolder();
	if (partPool.size() < MAX_POOL_PARTS) {
		partPool.push(part);
	} else {
		part.Destroy();
	}
}

export function acquireWedge(): WedgePart {
	const folder = getVfxFolder();
	let wedge = wedgePool.pop();
	if (wedge === undefined || wedge.Parent === undefined) {
		wedge = new Instance("WedgePart");
		wedge.Name = "VfxWedge";
		wedge.TopSurface = Enum.SurfaceType.Smooth;
		wedge.BottomSurface = Enum.SurfaceType.Smooth;
		wedge.Parent = folder;
	}
	wedge.Anchored = true;
	wedge.CanCollide = false;
	wedge.CanTouch = false;
	wedge.CanQuery = false;
	wedge.CastShadow = false;
	wedge.Massless = true;
	wedge.Material = Enum.Material.Neon;
	wedge.Transparency = 0;
	wedge.Size = Vector3.one;
	return wedge;
}

export function releaseWedge(wedge: WedgePart): void {
	if (wedge.Parent === undefined) {
		return;
	}
	wedge.Anchored = true;
	wedge.CanCollide = false;
	wedge.Transparency = 1;
	wedge.CFrame = PARKED_CF;
	wedge.Parent = getVfxFolder();
	if (wedgePool.size() < MAX_POOL_WEDGES) {
		wedgePool.push(wedge);
	} else {
		wedge.Destroy();
	}
}

export function acquireAttachment(): Attachment {
	const anchor = getVfxAnchor();
	let att = attachmentPool.pop();
	if (att === undefined || att.Parent === undefined) {
		att = new Instance("Attachment");
		att.Name = "VfxAtt";
		att.Parent = anchor;
	}
	att.Parent = anchor;
	att.CFrame = CFrame.identity;
	return att;
}

export function releaseAttachment(att: Attachment): void {
	if (att.Parent === undefined) {
		return;
	}
	const anchor = getVfxAnchor();
	att.Parent = anchor;
	att.Position = Vector3.zero;
	if (attachmentPool.size() < MAX_POOL_ATTACHMENTS) {
		attachmentPool.push(att);
	} else {
		att.Destroy();
	}
}

export function acquireEmitter(): ParticleEmitter {
	let emitter = emitterPool.pop();
	if (emitter === undefined || emitter.Parent === undefined) {
		emitter = new Instance("ParticleEmitter");
		emitter.Name = "VfxEmitter";
		emitter.Parent = getVfxAnchor();
	}
	emitter.Enabled = false;
	emitter.Rate = 0;
	emitter.LockedToPart = false;
	emitter.FlipbookLayout = Enum.ParticleFlipbookLayout.None;
	emitter.Shape = Enum.ParticleEmitterShape.Box;
	emitter.ShapeStyle = Enum.ParticleEmitterShapeStyle.Volume;
	emitter.ShapeInOut = Enum.ParticleEmitterShapeInOut.Outward;
	emitter.ShapePartial = 1;
	emitter.VelocityInheritance = 0;
	emitter.TimeScale = 1;
	emitter.ZOffset = 0;
	emitter.Rotation = new NumberRange(0, 360);
	emitter.RotSpeed = new NumberRange(0);
	emitter.Squash = new NumberSequence(0);
	emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
	emitter.EmissionDirection = Enum.NormalId.Top;
	emitter.SpreadAngle = new Vector2(180, 180);
	return emitter;
}

export function releaseEmitter(emitter: ParticleEmitter, clearNow: boolean): void {
	if (emitter.Parent === undefined) {
		return;
	}
	emitter.Enabled = false;
	emitter.Rate = 0;
	if (clearNow) {
		emitter.Clear();
	}
	emitter.Parent = getVfxAnchor();
	if (emitterPool.size() < MAX_POOL_EMITTERS) {
		emitterPool.push(emitter);
	} else {
		emitter.Destroy();
	}
}

export function acquireBeam(): Beam {
	let beam = beamPool.pop();
	if (beam === undefined || beam.Parent === undefined) {
		beam = new Instance("Beam");
		beam.Name = "VfxBeam";
		beam.Parent = getVfxAnchor();
	}
	beam.Enabled = true;
	beam.FaceCamera = true;
	beam.Segments = 1;
	beam.CurveSize0 = 0;
	beam.CurveSize1 = 0;
	beam.LightEmission = 1;
	beam.LightInfluence = 0;
	beam.Brightness = 3;
	beam.Texture = "";
	beam.TextureSpeed = 0;
	beam.TextureLength = 1;
	beam.ZOffset = 0;
	beam.Parent = getVfxAnchor();
	return beam;
}

export function releaseBeam(beam: Beam): void {
	if (beam.Parent === undefined) {
		return;
	}
	beam.Enabled = false;
	beam.Attachment0 = undefined;
	beam.Attachment1 = undefined;
	beam.Parent = getVfxAnchor();
	if (beamPool.size() < MAX_POOL_BEAMS) {
		beamPool.push(beam);
	} else {
		beam.Destroy();
	}
}

export function acquireLight(): PointLight {
	let light = lightPool.pop();
	if (light === undefined || light.Parent === undefined) {
		light = new Instance("PointLight");
		light.Name = "VfxLight";
		light.Parent = getVfxAnchor();
	}
	light.Enabled = true;
	light.Shadows = false;
	light.Brightness = 0;
	light.Range = 16;
	return light;
}

export function releaseLight(light: PointLight): void {
	if (light.Parent === undefined) {
		return;
	}
	light.Enabled = false;
	light.Brightness = 0;
	light.Parent = getVfxAnchor();
	if (lightPool.size() < MAX_POOL_LIGHTS) {
		lightPool.push(light);
	} else {
		light.Destroy();
	}
}

// ── Shared per-frame stepper (auto-disconnects when idle) ────────────────────

interface StepEntry {
	active: boolean;
	fn: (dt: number) => boolean;
}

const steps: Array<StepEntry> = [];
let stepConn: RBXScriptConnection | undefined;

function disconnectStepperIfIdle(): void {
	if (steps.size() === 0 && stepConn !== undefined) {
		stepConn.Disconnect();
		stepConn = undefined;
	}
}

function ensureStepper(): void {
	if (stepConn !== undefined) {
		return;
	}
	stepConn = RunService.RenderStepped.Connect((rawDt) => {
		const dt = math.min(rawDt, 0.05);
		const count = steps.size();
		let hasDead = false;
		for (let i = 0; i < count; i += 1) {
			const entry = steps[i];
			if (!entry.active) {
				hasDead = true;
				continue;
			}
			const keep = entry.fn(dt);
			if (!keep) {
				entry.active = false;
				hasDead = true;
			}
		}
		if (hasDead) {
			for (let i = steps.size() - 1; i >= 0; i -= 1) {
				if (!steps[i].active) {
					steps.remove(i);
				}
			}
		}
		disconnectStepperIfIdle();
	});
}

/** Registers a per-frame callback; disconnects RenderStepped automatically when empty. */
export function addStep(fn: (dt: number) => boolean): () => void {
	const entry: StepEntry = { active: true, fn };
	steps.push(entry);
	ensureStepper();
	return () => {
		entry.active = false;
	};
}
