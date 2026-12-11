import {
	acquireAttachment,
	acquireEmitter,
	addStep,
	celColorSequence,
	DUST_PALETTE,
	ELECTRIC_PALETTE,
	FIRE_PALETTE,
	motionCount,
	motionDuration,
	paletteColor,
	registerEffect,
	releaseAttachment,
	releaseEmitter,
	safeLookAt,
	SMOKE_PALETTE,
	TEXTURES,
	detailAt,
} from "./pool";
import { sprite, SpriteHandle } from "./sprites";
import { Aura, BurstKind, BurstOptions, Palette } from "./types";

const FLASH_PALETTE: Palette = ["#FFFFFF", "#FFF2B2", "#FF9A2E"];

interface PresetResult {
	defaultCount: number;
	maxLifetime: number;
	defaultSpread: Vector2;
	defaultDirection: Enum.NormalId;
}

function randomUnitInCone(direction: Vector3 | undefined, spreadDeg: number): Vector3 {
	if (direction !== undefined && direction.Magnitude > 0.0001) {
		const dir = direction.Unit;
		const upRef = math.abs(dir.Y) > 0.92 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
		const right = dir.Cross(upRef).Unit;
		const up = right.Cross(dir).Unit;
		const maxAngle = math.rad(math.clamp(spreadDeg, 0, 180));
		const phi = math.random() * maxAngle;
		const theta = math.random() * math.pi * 2;
		const sinPhi = math.sin(phi);
		return dir
			.mul(math.cos(phi))
			.add(right.mul(math.cos(theta) * sinPhi))
			.add(up.mul(math.sin(theta) * sinPhi)).Unit;
	}
	const theta = math.random() * math.pi * 2;
	const z = math.random() * 2 - 1;
	const r = math.sqrt(math.max(0, 1 - z * z));
	return new Vector3(r * math.cos(theta), z, r * math.sin(theta));
}

function configureEmitter(
	emitter: ParticleEmitter,
	kind: BurstKind,
	scale: number,
	palette: Palette | undefined,
): PresetResult {
	const s = math.max(scale, 0.2);

	if (kind === "fire") {
		emitter.Texture = TEXTURES.fire;
		emitter.Color = celColorSequence(palette, FIRE_PALETTE);
		emitter.LightEmission = 1;
		emitter.LightInfluence = 0;
		emitter.Brightness = 2.6;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.55 * s),
			new NumberSequenceKeypoint(0.2, 1.15 * s),
			new NumberSequenceKeypoint(0.7, 0.65 * s),
			new NumberSequenceKeypoint(1, 0.05 * s),
		]);
		emitter.Squash = new NumberSequence(0.3, 0.5);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.35),
			new NumberSequenceKeypoint(0.18, 0.25),
			new NumberSequenceKeypoint(0.75, 0.45),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.26);
		const maxLife = motionDuration(0.5);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(8 * s, 20 * s);
		emitter.Acceleration = new Vector3(0, 24 * s, 0);
		emitter.Drag = 3.5;
		emitter.RotSpeed = new NumberRange(-80, 80);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 18, maxLifetime: maxLife, defaultSpread: new Vector2(55, 55), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "sparks") {
		emitter.Texture = TEXTURES.fireSparks;
		emitter.Color = celColorSequence(palette, ELECTRIC_PALETTE);
		emitter.LightEmission = 1;
		emitter.LightInfluence = 0;
		emitter.Brightness = 3.8;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.4 * s),
			new NumberSequenceKeypoint(0.35, 0.28 * s),
			new NumberSequenceKeypoint(1, 0),
		]);
		emitter.Squash = new NumberSequence(-1.45, -0.55);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0),
			new NumberSequenceKeypoint(0.72, 0),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.18);
		const maxLife = motionDuration(0.4);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(32 * s, 64 * s);
		emitter.Acceleration = new Vector3(0, -44, 0);
		emitter.Drag = 7.5;
		emitter.Rotation = new NumberRange(0);
		emitter.RotSpeed = new NumberRange(0);
		emitter.Orientation = Enum.ParticleOrientation.VelocityParallel;
		return { defaultCount: 22, maxLifetime: maxLife, defaultSpread: new Vector2(180, 180), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "embers") {
		emitter.Texture = TEXTURES.sparkles;
		emitter.Color = celColorSequence(palette, FIRE_PALETTE);
		emitter.LightEmission = 1;
		emitter.LightInfluence = 0;
		emitter.Brightness = 3.0;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.18 * s),
			new NumberSequenceKeypoint(0.5, 0.22 * s),
			new NumberSequenceKeypoint(1, 0),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.15),
			new NumberSequenceKeypoint(0.2, 0),
			new NumberSequenceKeypoint(0.78, 0.12),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.85);
		const maxLife = motionDuration(1.7);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(2.5 * s, 7 * s);
		emitter.Acceleration = new Vector3(0, 4.5, 0);
		emitter.Drag = 1.8;
		emitter.RotSpeed = new NumberRange(-140, 140);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 16, maxLifetime: maxLife, defaultSpread: new Vector2(75, 75), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "smoke") {
		emitter.Texture = TEXTURES.explosionSmoke;
		emitter.Color = celColorSequence(palette, SMOKE_PALETTE);
		emitter.LightEmission = 0;
		emitter.LightInfluence = 0.85;
		emitter.Brightness = 1;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 1.3 * s),
			new NumberSequenceKeypoint(0.25, 2.8 * s),
			new NumberSequenceKeypoint(0.8, 3.8 * s),
			new NumberSequenceKeypoint(1, 4.2 * s),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.52),
			new NumberSequenceKeypoint(0.2, 0.38),
			new NumberSequenceKeypoint(0.7, 0.55),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.9);
		const maxLife = motionDuration(1.55);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(5 * s, 13 * s);
		emitter.Acceleration = new Vector3(0, 5, 0);
		emitter.Drag = 4.2;
		emitter.RotSpeed = new NumberRange(-45, 45);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 14, maxLifetime: maxLife, defaultSpread: new Vector2(120, 120), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "flash") {
		emitter.Texture = TEXTURES.glow;
		emitter.Color = celColorSequence(palette, FLASH_PALETTE);
		emitter.LightEmission = 1;
		emitter.LightInfluence = 0;
		emitter.Brightness = 4.5;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 2.5 * s),
			new NumberSequenceKeypoint(0.22, 4.4 * s),
			new NumberSequenceKeypoint(1, 0.8 * s),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.18),
			new NumberSequenceKeypoint(0.25, 0.25),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.1);
		const maxLife = motionDuration(0.16);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(0, 0.4);
		emitter.Acceleration = Vector3.zero;
		emitter.Drag = 0;
		emitter.ZOffset = 1.5;
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 1, maxLifetime: maxLife, defaultSpread: new Vector2(180, 180), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "dust") {
		emitter.Texture = TEXTURES.smoke;
		emitter.Color = celColorSequence(palette, DUST_PALETTE);
		emitter.LightEmission = 0;
		emitter.LightInfluence = 0.9;
		emitter.Brightness = 1;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.9 * s),
			new NumberSequenceKeypoint(0.3, 2.1 * s),
			new NumberSequenceKeypoint(1, 3.0 * s),
		]);
		emitter.Squash = new NumberSequence(-0.35);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.55),
			new NumberSequenceKeypoint(0.22, 0.42),
			new NumberSequenceKeypoint(0.72, 0.6),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.55);
		const maxLife = motionDuration(1.0);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(13 * s, 26 * s);
		emitter.Acceleration = new Vector3(0, 1.2, 0);
		emitter.Drag = 5.2;
		emitter.RotSpeed = new NumberRange(-60, 60);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 16, maxLifetime: maxLife, defaultSpread: new Vector2(12, 180), defaultDirection: Enum.NormalId.Front };
	}

	// electric
	emitter.Texture = TEXTURES.sparkle;
	emitter.Color = celColorSequence(palette, ELECTRIC_PALETTE);
	emitter.LightEmission = 1;
	emitter.LightInfluence = 0;
	emitter.Brightness = 4.2;
	emitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.45 * s),
		new NumberSequenceKeypoint(0.4, 0.2 * s),
		new NumberSequenceKeypoint(0.7, 0.38 * s),
		new NumberSequenceKeypoint(1, 0),
	]);
	emitter.Squash = new NumberSequence(-1.1, 0.9);
	emitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.1),
		new NumberSequenceKeypoint(0.45, 0.72),
		new NumberSequenceKeypoint(0.65, 0.1),
		new NumberSequenceKeypoint(1, 1),
	]);
	const minLife = motionDuration(0.08);
	const maxLife = motionDuration(0.18);
	emitter.Lifetime = new NumberRange(minLife, maxLife);
	emitter.Speed = new NumberRange(14 * s, 30 * s);
	emitter.Acceleration = Vector3.zero;
	emitter.Drag = 9;
	emitter.RotSpeed = new NumberRange(-360, 360);
	emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
	return { defaultCount: 14, maxLifetime: maxLife, defaultSpread: new Vector2(180, 180), defaultDirection: Enum.NormalId.Top };
}

function spawnBurstSprites(
	kind: BurstKind,
	at: Vector3,
	scale: number,
	rawCount: number,
	options: BurstOptions | undefined,
): void {
	const s = math.max(scale, 0.25);
	const palette = options?.palette;
	const dir = options?.direction;
	const spread = options?.spread;

	if (kind === "fire") {
		const n = motionCount(math.clamp(math.floor(rawCount * 0.28), 3, 7), at);
		const fireDir = dir !== undefined ? dir : new Vector3(0, 1, 0);
		const fireSpread = spread !== undefined ? spread : 55;
		for (let i = 0; i < n; i += 1) {
			const vDir = randomUnitInCone(fireDir, fireSpread);
			const offset = new Vector3((math.random() - 0.5) * 1.4 * s, math.random() * 0.7 * s, (math.random() - 0.5) * 1.4 * s);
			const baseSize = (2.3 + math.random() * 1.5) * s;
			sprite("fire", at.add(offset), {
				size: new Vector2(baseSize * 0.88, baseSize * 1.12),
				fps: 24,
				loop: true,
				startFrame: math.random(0, 15),
				life: motionDuration(0.42 + math.random() * 0.24),
				velocity: vDir.mul((7 + math.random() * 9) * s),
				drag: 3.3,
				gravity: -16 * s,
				grow: 1.5,
				fadeIn: 0.08,
				fadeOut: 0.35,
				brightness: 2.35,
				flip: math.random() < 0.5,
			});
		}
		return;
	}

	if (kind === "flash") {
		const rot = math.random() * 360;
		const mainTint = paletteColor(palette, 0, FLASH_PALETTE);
		sprite("impact", at, {
			size: 5.2 * s,
			life: motionDuration(0.19),
			rotation: rot,
			spin: (math.random() - 0.5) * 140,
			grow: 1.85,
			fadeIn: 0.04,
			fadeOut: 0.72,
			tint: mainTint,
			brightness: 3.4,
		});
		if (rawCount >= 4) {
			const subTint = paletteColor(palette, 1, FLASH_PALETTE);
			sprite("impact", at, {
				size: 3.6 * s,
				life: motionDuration(0.14),
				rotation: rot + 42,
				spin: (math.random() - 0.5) * 180,
				grow: 1.55,
				fadeIn: 0.04,
				fadeOut: 0.7,
				tint: subTint,
				brightness: 2.8,
			});
		}
		return;
	}

	if (kind === "smoke") {
		const n = motionCount(math.clamp(math.floor(rawCount * 0.45), 3, 6), at);
		const smokeDir = dir !== undefined ? dir : new Vector3(0, 1, 0);
		const smokeSpread = spread !== undefined ? spread : 95;
		for (let i = 0; i < n; i += 1) {
			const vDir = randomUnitInCone(smokeDir, smokeSpread);
			const offset = new Vector3((math.random() - 0.5) * 2.0 * s, math.random() * 0.9 * s, (math.random() - 0.5) * 2.0 * s);
			sprite("smoke", at.add(offset), {
				size: (3.4 + math.random() * 2.2) * s,
				fps: 14,
				life: motionDuration(0.95 + math.random() * 0.42),
				velocity: vDir.mul((5 + math.random() * 8.5) * s),
				drag: 3.8,
				gravity: -4.2,
				grow: 1.55,
				rotation: math.random() * 360,
				spin: (math.random() - 0.5) * 48,
				fadeIn: 0.08,
				fadeOut: 0.28,
				tint: paletteColor(palette, i % 2, SMOKE_PALETTE),
				brightness: 1.15,
				lightInfluence: 0.25,
				flip: math.random() < 0.5,
			});
		}
		return;
	}

	if (kind === "dust") {
		const n = motionCount(math.clamp(math.floor(rawCount * 0.35), 2, 5), at);
		for (let i = 0; i < n; i += 1) {
			let vDir: Vector3;
			if (dir !== undefined) {
				vDir = randomUnitInCone(dir, spread !== undefined ? spread : 55);
			} else {
				const angle = (i / n) * math.pi * 2 + (math.random() - 0.5) * 0.6;
				vDir = new Vector3(math.cos(angle), 0.14 + math.random() * 0.18, math.sin(angle)).Unit;
			}
			sprite("smoke", at.add(new Vector3(0, 0.35 * s, 0)), {
				size: (2.6 + math.random() * 1.6) * s,
				fps: 16,
				life: motionDuration(0.65 + math.random() * 0.35),
				velocity: vDir.mul((10 + math.random() * 12) * s),
				drag: 4.8,
				gravity: -1.4,
				grow: 1.6,
				rotation: math.random() * 360,
				spin: (math.random() - 0.5) * 65,
				fadeIn: 0.08,
				fadeOut: 0.34,
				tint: paletteColor(palette, i % 2, DUST_PALETTE),
				brightness: 1.1,
				lightInfluence: 0.3,
				flip: math.random() < 0.5,
			});
		}
		return;
	}

	if (kind === "sparks") {
		const n = motionCount(math.clamp(math.floor(rawCount * 0.38), 4, 8), at);
		for (let i = 0; i < n; i += 1) {
			const vDir = randomUnitInCone(dir, spread !== undefined ? spread : 180);
			sprite("spark", at, {
				size: (0.95 + math.random() * 0.85) * s,
				life: motionDuration(0.24 + math.random() * 0.22),
				velocity: vDir.mul((18 + math.random() * 26) * s),
				drag: 4.5,
				gravity: 48,
				grow: 0.2,
				rotation: math.random() * 360,
				spin: (math.random() * 2 - 1) * 460,
				fadeOut: 0.42,
				tint: paletteColor(palette, i % 2, ELECTRIC_PALETTE),
				brightness: 3.1,
			});
		}
		return;
	}

	if (kind === "embers") {
		const n = motionCount(math.clamp(math.floor(rawCount * 0.32), 3, 7), at);
		const emberDir = dir !== undefined ? dir : new Vector3(0, 1, 0);
		const emberSpread = spread !== undefined ? spread : 80;
		for (let i = 0; i < n; i += 1) {
			const vDir = randomUnitInCone(emberDir, emberSpread);
			sprite("spark", at.add(new Vector3((math.random() - 0.5) * 1.4 * s, 0, (math.random() - 0.5) * 1.4 * s)), {
				size: (0.65 + math.random() * 0.6) * s,
				life: motionDuration(0.85 + math.random() * 0.7),
				velocity: vDir.mul((3.5 + math.random() * 6.5) * s),
				drag: 1.8,
				gravity: -5.5,
				grow: 0.25,
				rotation: math.random() * 360,
				spin: (math.random() * 2 - 1) * 220,
				fadeIn: 0.1,
				fadeOut: 0.4,
				tint: paletteColor(palette, i % 2, FIRE_PALETTE),
				brightness: 2.7,
			});
		}
		return;
	}

	// electric: flickering cel-shaded lightning variants (new variant every 0.05s)
	const n = motionCount(math.clamp(math.floor(rawCount * 0.4), 3, 6), at);
	for (let i = 0; i < n; i += 1) {
		const offset = randomUnitInCone(undefined, 180).mul((0.5 + math.random() * 1.2) * s);
		const vDir = randomUnitInCone(dir, spread !== undefined ? spread : 180);
		sprite("electric", at.add(offset), {
			size: (2.2 + math.random() * 1.6) * s,
			life: motionDuration(0.2 + math.random() * 0.16),
			velocity: vDir.mul((3 + math.random() * 8) * s),
			drag: 6,
			grow: 1.15,
			rotation: math.random() * 360,
			flickerInterval: 0.05,
			fadeOut: 0.35,
			tint: paletteColor(palette, i % 2, ELECTRIC_PALETTE),
			brightness: 3.3,
		});
	}
}

/** One-shot burst at a point. */
export function burst(kind: BurstKind, at: Vector3, options?: BurstOptions): void {
	if (detailAt(at) <= 0) {
		return;
	}
	const scale = options?.scale !== undefined ? options.scale : 1;
	const att = acquireAttachment();
	const emitter = acquireEmitter();
	let cleanupThread: thread | undefined;

	const handle = registerEffect({ emitters: 1 }, (evicted) => {
		if (cleanupThread !== undefined && cleanupThread !== coroutine.running()) {
			pcall(() => {
				task.cancel(cleanupThread as thread);
			});
		}
		cleanupThread = undefined;
		releaseEmitter(emitter, evicted);
		releaseAttachment(att);
	});

	const preset = configureEmitter(emitter, kind, scale, options?.palette);

	if (options?.direction !== undefined && options.direction.Magnitude > 0.0001) {
		att.WorldCFrame = safeLookAt(at, at.add(options.direction.Unit));
		emitter.EmissionDirection = Enum.NormalId.Front;
		const spreadDeg = math.clamp(options.spread !== undefined ? options.spread : 35, 0, 180);
		emitter.SpreadAngle = new Vector2(spreadDeg, spreadDeg);
	} else {
		att.WorldCFrame = new CFrame(at);
		emitter.EmissionDirection = preset.defaultDirection;
		if (options?.spread !== undefined) {
			const spreadDeg = math.clamp(options.spread, 0, 180);
			emitter.SpreadAngle = new Vector2(spreadDeg, spreadDeg);
		} else {
			emitter.SpreadAngle = preset.defaultSpread;
		}
	}

	const requestedCount = math.max(1, math.floor(options?.count !== undefined ? options.count : preset.defaultCount));
	spawnBurstSprites(kind, at, scale, requestedCount, options);

	// Secondary soft emitter layer for glow/volume behind the cel-shaded sprites.
	emitter.Parent = att;
	const secondaryRatio = kind === "flash" ? 1 : 0.35;
	const emitCount = motionCount(math.max(1, math.floor(requestedCount * secondaryRatio)), at);
	emitter.Emit(emitCount);

	cleanupThread = task.delay(preset.maxLifetime + 0.08, () => {
		cleanupThread = undefined;
		handle.release(false);
	});
}

interface AuraSpriteSlot {
	handle: SpriteHandle;
	localOffset: Vector3;
	baseSize: Vector2;
	phase: number;
}

function randomLocalOffset(halfSize: Vector3, pad: number): Vector3 {
	return new Vector3(
		(math.random() * 2 - 1) * (halfSize.X + pad),
		(math.random() * 2 - 1) * (halfSize.Y + pad),
		(math.random() * 2 - 1) * (halfSize.Z + pad),
	);
}

/** Sprites + secondary emitters stuck to a part until stopped (charging, burning). intensity 0..1, live. */
export function aura(
	kind: "fire" | "electric" | "embers",
	part: BasePart,
	options?: { scale?: number; palette?: Palette },
): Aura & { setIntensity(intensity: number): void } {
	const scale = options?.scale !== undefined ? options.scale : 0.75;
	const emitter = acquireEmitter();
	const spriteSlots: Array<AuraSpriteSlot> = [];
	let stopped = false;
	let currentIntensity = 1;
	let decayThread: thread | undefined;
	let ancestryConn: RBXScriptConnection | undefined;
	let stopStep: (() => void) | undefined;

	const destroySprites = (): void => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const slot of spriteSlots) {
			slot.handle.destroy();
		}
		spriteSlots.clear();
	};

	const handle = registerEffect({ emitters: 1 }, (evicted) => {
		stopped = true;
		destroySprites();
		if (ancestryConn !== undefined) {
			ancestryConn.Disconnect();
			ancestryConn = undefined;
		}
		if (decayThread !== undefined && decayThread !== coroutine.running()) {
			pcall(() => {
				task.cancel(decayThread as thread);
			});
		}
		decayThread = undefined;
		releaseEmitter(emitter, evicted);
	});

	const preset = configureEmitter(emitter, kind, scale, options?.palette);
	emitter.LockedToPart = kind === "electric";
	emitter.SpreadAngle = kind === "fire" ? new Vector2(32, 32) : new Vector2(180, 180);
	emitter.EmissionDirection = Enum.NormalId.Top;
	if (kind === "fire") {
		emitter.Speed = new NumberRange(3 * scale, 8 * scale);
		emitter.Acceleration = new Vector3(0, 16 * scale, 0);
	} else if (kind === "electric") {
		emitter.Speed = new NumberRange(1.5 * scale, 5 * scale);
	} else {
		emitter.Speed = new NumberRange(2 * scale, 5.5 * scale);
	}

	const baseRate = motionCount(kind === "fire" ? 14 : kind === "electric" ? 12 : 12, part.Position);
	emitter.Rate = baseRate;
	emitter.Enabled = true;
	emitter.Parent = part;

	const half = part.Size.mul(0.5);
	const slotCount = motionCount(kind === "embers" ? 2 : 3, part.Position);
	for (let i = 0; i < slotCount; i += 1) {
		const localOffset =
			kind === "fire"
				? new Vector3(
						(math.random() * 2 - 1) * half.X * 0.75,
						(i / math.max(slotCount - 1, 1) - 0.35) * half.Y * 1.1,
						(math.random() * 2 - 1) * half.Z * 0.75,
					)
				: randomLocalOffset(half, 0.35);
		const worldPos = part.CFrame.PointToWorldSpace(localOffset);

		if (kind === "fire") {
			const sz = new Vector2((2.0 + math.random() * 0.7) * scale, (2.5 + math.random() * 0.8) * scale);
			const sp = sprite("fire", worldPos, {
				size: sz,
				fps: 22 + i * 2,
				loop: true,
				startFrame: (i * 5) % 16,
				life: math.huge,
				brightness: 2.4,
				flip: i % 2 === 1,
			});
			spriteSlots.push({ handle: sp, localOffset, baseSize: sz, phase: i * 2.1 });
		} else if (kind === "electric") {
			const s = (2.1 + math.random() * 0.9) * scale;
			const sz = new Vector2(s, s);
			const sp = sprite("electric", worldPos, {
				size: sz,
				life: math.huge,
				flickerInterval: 0.05,
				rotation: math.random() * 360,
				tint: paletteColor(options?.palette, i % 2, ELECTRIC_PALETTE),
				brightness: 3.3,
			});
			spriteSlots.push({ handle: sp, localOffset, baseSize: sz, phase: i * 1.7 });
		} else {
			const s = (0.85 + math.random() * 0.45) * scale;
			const sz = new Vector2(s, s);
			const sp = sprite("spark", worldPos, {
				size: sz,
				life: math.huge,
				spin: (i % 2 === 0 ? 1 : -1) * 180,
				tint: paletteColor(options?.palette, i % 2, FIRE_PALETTE),
				brightness: 2.7,
			});
			spriteSlots.push({ handle: sp, localOffset, baseSize: sz, phase: i * 3.1 });
		}
	}

	let elapsed = 0;
	let hopAccum = 0;
	stopStep = addStep((dt) => {
		if (stopped || !handle.isAlive() || part.Parent === undefined) {
			return false;
		}
		elapsed += dt;
		hopAccum += dt;
		const hopNow = kind === "electric" && hopAccum >= 0.05;
		if (hopNow) {
			hopAccum -= 0.05;
		}
		const cf = part.CFrame;
		const curHalf = part.Size.mul(0.5);
		const sizeFactor = 0.45 + 0.55 * currentIntensity;
		const trans = currentIntensity <= 0.02 ? 1 : math.clamp((1 - currentIntensity) * 0.65, 0, 0.95);

		for (const slot of spriteSlots) {
			if (!slot.handle.isAlive()) {
				continue;
			}
			if (hopNow) {
				slot.localOffset = randomLocalOffset(curHalf, 0.45);
			}
			let worldPos = cf.PointToWorldSpace(slot.localOffset);
			if (kind === "fire") {
				const bob = math.sin(elapsed * 14 + slot.phase) * 0.25 * scale;
				worldPos = worldPos.add(new Vector3(0, bob + 0.3 * scale, 0));
			} else if (kind === "embers") {
				const angle = elapsed * 2.8 + slot.phase;
				worldPos = cf.Position.add(
					new Vector3(math.cos(angle) * (curHalf.X + 0.6), math.sin(elapsed * 3.5 + slot.phase) * curHalf.Y, math.sin(angle) * (curHalf.Z + 0.6)),
				);
			}
			slot.handle.moveTo(worldPos);
			slot.handle.setSize(slot.baseSize.mul(sizeFactor));
			slot.handle.setTransparency(trans);
		}
		return true;
	});

	const stopAura = (): void => {
		if (stopped) {
			return;
		}
		stopped = true;
		destroySprites();
		if (ancestryConn !== undefined) {
			ancestryConn.Disconnect();
			ancestryConn = undefined;
		}
		emitter.Enabled = false;
		emitter.Rate = 0;
		decayThread = task.delay(preset.maxLifetime + 0.08, () => {
			decayThread = undefined;
			handle.release(false);
		});
	};

	ancestryConn = part.AncestryChanged.Connect((_, parent) => {
		if (parent === undefined) {
			handle.release(true);
		}
	});

	return {
		stop(): void {
			stopAura();
		},
		setIntensity(intensity: number): void {
			if (stopped || !handle.isAlive()) {
				return;
			}
			currentIntensity = math.clamp(intensity, 0, 1);
			emitter.Rate = baseRate * currentIntensity;
			emitter.Enabled = currentIntensity > 0;
		},
	};
}
