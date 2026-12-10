import {
	acquireAttachment,
	acquireEmitter,
	celColorSequence,
	DUST_PALETTE,
	ELECTRIC_PALETTE,
	FIRE_PALETTE,
	motionCount,
	motionDuration,
	registerEffect,
	releaseAttachment,
	releaseEmitter,
	safeLookAt,
	SMOKE_PALETTE,
	TEXTURES,
} from "./pool";
import { Aura, BurstKind, BurstOptions, Palette } from "./types";

interface PresetResult {
	defaultCount: number;
	maxLifetime: number;
	defaultSpread: Vector2;
	defaultDirection: Enum.NormalId;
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
		emitter.Brightness = 3.4;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.7 * s),
			new NumberSequenceKeypoint(0.16, 1.55 * s),
			new NumberSequenceKeypoint(0.68, 0.85 * s),
			new NumberSequenceKeypoint(1, 0.05 * s),
		]);
		emitter.Squash = new NumberSequence(0.35, 0.55);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.1),
			new NumberSequenceKeypoint(0.12, 0),
			new NumberSequenceKeypoint(0.74, 0.08),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.28);
		const maxLife = motionDuration(0.54);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(8 * s, 21 * s);
		emitter.Acceleration = new Vector3(0, 26 * s, 0);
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
		emitter.Brightness = 4.2;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.48 * s),
			new NumberSequenceKeypoint(0.35, 0.34 * s),
			new NumberSequenceKeypoint(1, 0),
		]);
		emitter.Squash = new NumberSequence(-1.45, -0.55);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0),
			new NumberSequenceKeypoint(0.72, 0),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.18);
		const maxLife = motionDuration(0.42);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(34 * s, 68 * s);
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
		emitter.Brightness = 3.2;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.2 * s),
			new NumberSequenceKeypoint(0.5, 0.26 * s),
			new NumberSequenceKeypoint(1, 0),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.15),
			new NumberSequenceKeypoint(0.2, 0),
			new NumberSequenceKeypoint(0.78, 0.08),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.85);
		const maxLife = motionDuration(1.75);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(2.5 * s, 7.5 * s);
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
			new NumberSequenceKeypoint(0, 1.6 * s),
			new NumberSequenceKeypoint(0.25, 3.4 * s),
			new NumberSequenceKeypoint(0.8, 4.6 * s),
			new NumberSequenceKeypoint(1, 5.2 * s),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.35),
			new NumberSequenceKeypoint(0.16, 0.12),
			new NumberSequenceKeypoint(0.68, 0.25),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.95);
		const maxLife = motionDuration(1.65);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(5 * s, 14 * s);
		emitter.Acceleration = new Vector3(0, 5.5, 0);
		emitter.Drag = 4.2;
		emitter.RotSpeed = new NumberRange(-45, 45);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		return { defaultCount: 14, maxLifetime: maxLife, defaultSpread: new Vector2(120, 120), defaultDirection: Enum.NormalId.Top };
	}

	if (kind === "flash") {
		emitter.Texture = TEXTURES.glow;
		emitter.Color = celColorSequence(palette, ["#FFFFFF", "#FFF2B2", "#FF9A2E"]);
		emitter.LightEmission = 1;
		emitter.LightInfluence = 0;
		emitter.Brightness = 5;
		emitter.Size = new NumberSequence([
			new NumberSequenceKeypoint(0, 3.0 * s),
			new NumberSequenceKeypoint(0.22, 5.2 * s),
			new NumberSequenceKeypoint(1, 1.0 * s),
		]);
		emitter.Squash = new NumberSequence(0);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0),
			new NumberSequenceKeypoint(0.25, 0.05),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.1);
		const maxLife = motionDuration(0.16);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(0, 0.4);
		emitter.Acceleration = Vector3.zero;
		emitter.Drag = 0;
		emitter.ZOffset = 2;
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
			new NumberSequenceKeypoint(0, 1.1 * s),
			new NumberSequenceKeypoint(0.3, 2.5 * s),
			new NumberSequenceKeypoint(1, 3.5 * s),
		]);
		emitter.Squash = new NumberSequence(-0.35);
		emitter.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0.42),
			new NumberSequenceKeypoint(0.2, 0.24),
			new NumberSequenceKeypoint(0.72, 0.45),
			new NumberSequenceKeypoint(1, 1),
		]);
		const minLife = motionDuration(0.55);
		const maxLife = motionDuration(1.05);
		emitter.Lifetime = new NumberRange(minLife, maxLife);
		emitter.Speed = new NumberRange(14 * s, 28 * s);
		emitter.Acceleration = new Vector3(0, 1.2, 0);
		emitter.Drag = 5.2;
		emitter.RotSpeed = new NumberRange(-60, 60);
		emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
		// Horizontal ground-hugging fan when no explicit direction is supplied.
		return { defaultCount: 16, maxLifetime: maxLife, defaultSpread: new Vector2(12, 180), defaultDirection: Enum.NormalId.Front };
	}

	// electric
	emitter.Texture = TEXTURES.sparkle;
	emitter.Color = celColorSequence(palette, ELECTRIC_PALETTE);
	emitter.LightEmission = 1;
	emitter.LightInfluence = 0;
	emitter.Brightness = 5;
	emitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.55 * s),
		new NumberSequenceKeypoint(0.4, 0.22 * s),
		new NumberSequenceKeypoint(0.7, 0.48 * s),
		new NumberSequenceKeypoint(1, 0),
	]);
	emitter.Squash = new NumberSequence(-1.1, 0.9);
	emitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0),
		new NumberSequenceKeypoint(0.45, 0.72),
		new NumberSequenceKeypoint(0.65, 0),
		new NumberSequenceKeypoint(1, 1),
	]);
	const minLife = motionDuration(0.08);
	const maxLife = motionDuration(0.18);
	emitter.Lifetime = new NumberRange(minLife, maxLife);
	emitter.Speed = new NumberRange(14 * s, 32 * s);
	emitter.Acceleration = Vector3.zero;
	emitter.Drag = 9;
	emitter.RotSpeed = new NumberRange(-360, 360);
	emitter.Orientation = Enum.ParticleOrientation.FacingCamera;
	return { defaultCount: 14, maxLifetime: maxLife, defaultSpread: new Vector2(180, 180), defaultDirection: Enum.NormalId.Top };
}

/** One-shot burst at a point. */
export function burst(kind: BurstKind, at: Vector3, options?: BurstOptions): void {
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

	emitter.Parent = att;
	const emitCount = motionCount(math.max(1, math.floor(options?.count !== undefined ? options.count : preset.defaultCount)));
	emitter.Emit(emitCount);

	cleanupThread = task.delay(preset.maxLifetime + 0.08, () => {
		cleanupThread = undefined;
		handle.release(false);
	});
}

/** Emitters stuck to a part until stopped (charging, burning). intensity 0..1, can be changed live. */
export function aura(
	kind: "fire" | "electric" | "embers",
	part: BasePart,
	options?: { scale?: number; palette?: Palette },
): Aura & { setIntensity(intensity: number): void } {
	const scale = options?.scale !== undefined ? options.scale : 0.75;
	const emitter = acquireEmitter();
	let stopped = false;
	let decayThread: thread | undefined;
	let ancestryConn: RBXScriptConnection | undefined;

	const handle = registerEffect({ emitters: 1 }, (evicted) => {
		stopped = true;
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
		emitter.Speed = new NumberRange(3 * scale, 9 * scale);
		emitter.Acceleration = new Vector3(0, 18 * scale, 0);
	} else if (kind === "electric") {
		emitter.Speed = new NumberRange(1.5 * scale, 5 * scale);
	} else {
		emitter.Speed = new NumberRange(2 * scale, 5.5 * scale);
	}

	const baseRate = motionCount(kind === "fire" ? 36 : kind === "electric" ? 30 : 18);
	emitter.Rate = baseRate;
	emitter.Enabled = true;
	emitter.Parent = part;

	const stopAura = (): void => {
		if (stopped) {
			return;
		}
		stopped = true;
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
			// Part left the DataModel; recycle immediately so we don't leak with a destroyed character.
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
			const clamped = math.clamp(intensity, 0, 1);
			emitter.Rate = baseRate * clamped;
			emitter.Enabled = clamped > 0;
		},
	};
}
