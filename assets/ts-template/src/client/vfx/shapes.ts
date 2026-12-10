import { sampleGround } from "./ground";
import { burst } from "./particles";
import {
	acquireEmitter,
	acquirePart,
	acquireWedge,
	addStep,
	celColorSequence,
	FIRE_PALETTE,
	motionCount,
	motionDuration,
	paletteColor,
	registerEffect,
	releaseEmitter,
	releasePart,
	releaseWedge,
	SMOKE_PALETTE,
	TEXTURES,
} from "./pool";
import { lightPulse } from "./screen";
import { Palette, ShapeOptions } from "./types";

/** Bright dome that grows from 0 to radius then fades: the core of an explosion. */
export function dome(at: Vector3, radius: number, options?: ShapeOptions): void {
	const safeRadius = math.max(radius, 1);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.78), 0.16);
	const coreColor = paletteColor(options?.palette, 0, FIRE_PALETTE);
	const shellColor = paletteColor(options?.palette, 1, FIRE_PALETTE);
	const rimColor = paletteColor(options?.palette, 2, FIRE_PALETTE);

	const core = acquirePart(Enum.PartType.Ball);
	const shell = acquirePart(Enum.PartType.Ball);
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: 2 }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		releasePart(core);
		releasePart(shell);
	});

	core.Material = Enum.Material.Neon;
	core.Color = shellColor;
	core.Transparency = 0.1;
	core.CFrame = new CFrame(at);
	core.Size = Vector3.one.mul(safeRadius * 0.18);

	// ForceField: bright rim, see-through centre, so the core and rocks stay readable.
	shell.Material = Enum.Material.ForceField;
	shell.Color = rimColor;
	shell.Transparency = 0;
	shell.CFrame = new CFrame(at);
	shell.Size = Vector3.one.mul(safeRadius * 0.24);


	lightPulse(at.add(new Vector3(0, safeRadius * 0.35, 0)), safeRadius * 2.6, total * 0.75, options?.palette);

	const coreDiameter = safeRadius * 1.3;
	const shellDiameter = safeRadius * 2.0;
	let elapsed = 0;

	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= total) {
			handle.release(false);
			return false;
		}
		const t = math.clamp(elapsed / total, 0, 1);

		// Fast in (ease-out quart), brief bright hold, then smooth expansion fade.
		let scale = 1;
		if (t < 0.36) {
			const u = t / 0.36;
			const inv = 1 - u;
			scale = 0.1 + 0.9 * (1 - inv * inv * inv * inv);
		} else if (t < 0.54) {
			const u = (t - 0.36) / 0.18;
			scale = 1 + u * 0.05;
		} else {
			const u = (t - 0.54) / 0.46;
			scale = 1.05 + u * 0.1;
		}

		core.Size = Vector3.one.mul(coreDiameter * scale);
		shell.Size = Vector3.one.mul(shellDiameter * scale);

		if (t < 0.48) {
			core.Transparency = 0.1;
			shell.Transparency = 0;
		} else {
			const coreFade = math.clamp((t - 0.48) / 0.38, 0, 1);
			const shellFade = math.clamp((t - 0.52) / 0.48, 0, 1);
			core.Transparency = 0.1 + 0.9 * coreFade;
			shell.Transparency = shellFade * shellFade;
		}
		return true;
	});
}

/** Flat ring on the ground that races outwards. */
export function shockwave(at: Vector3, radius: number, options?: ShapeOptions): void {
	const safeRadius = math.max(radius, 2);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.48), 0.12);
	const sample = sampleGround(at);
	const groundPos = sample !== undefined ? sample.position : at;

	const coreColor = paletteColor(options?.palette, 0, FIRE_PALETTE);
	const outerColor = paletteColor(options?.palette, 1, FIRE_PALETTE);

	const outerDisc = acquirePart(Enum.PartType.Cylinder);
	const innerDisc = acquirePart(Enum.PartType.Cylinder);
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: 2 }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		releasePart(outerDisc);
		releasePart(innerDisc);
	});

	// Cylinder's circular axis is local X; rotating 90 deg around Z lays the disc flat on XZ.
	const outerCf = new CFrame(groundPos.add(new Vector3(0, 0.16, 0))).mul(CFrame.Angles(0, 0, math.pi * 0.5));
	const innerCf = new CFrame(groundPos.add(new Vector3(0, 0.24, 0))).mul(CFrame.Angles(0, 0, math.pi * 0.5));

	outerDisc.Material = Enum.Material.ForceField;
	outerDisc.Color = outerColor;
	outerDisc.Transparency = 0;
	outerDisc.CFrame = outerCf;
	outerDisc.Size = new Vector3(0.18, safeRadius * 0.25, safeRadius * 0.25);

	innerDisc.Material = Enum.Material.Neon;
	innerDisc.Color = coreColor;
	innerDisc.Transparency = 0.55;
	innerDisc.CFrame = innerCf;
	innerDisc.Size = new Vector3(0.14, safeRadius * 0.18, safeRadius * 0.18);

	burst("dust", groundPos.add(new Vector3(0, 0.45, 0)), {
		count: 14,
		scale: math.clamp(safeRadius / 14, 0.7, 2.2),
	});

	const targetDiameter = safeRadius * 2;
	let elapsed = 0;

	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= total) {
			handle.release(false);
			return false;
		}
		const t = math.clamp(elapsed / total, 0, 1);
		const inv = 1 - t;
		const grow = 1 - inv * inv * inv;
		const outerD = math.max(0.5, targetDiameter * (0.12 + 0.88 * grow));
		const innerD = math.max(0.4, targetDiameter * (0.08 + 0.76 * grow));

		outerDisc.Size = new Vector3(0.22 * (1 - t * 0.5), outerD, outerD);
		innerDisc.Size = new Vector3(0.16 * (1 - t * 0.6), innerD, innerD);
		outerDisc.Transparency = t * t;
		innerDisc.Transparency = 0.55 + 0.45 * math.clamp(t * 3, 0, 1);
		return true;
	});
}

interface RingSegment {
	part: Part;
	basePos: Vector3;
	angle: number;
	width: number;
	phase: number;
}

/** Wall of fire on a circle, rising then dying down. */
export function fireRing(at: Vector3, radius: number, options?: ShapeOptions & { height?: number }): void {
	const safeRadius = math.max(radius, 3);
	const wallHeight = math.max(options?.height !== undefined ? options.height : 8, 2);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 3.0), 0.7);
	const sample = sampleGround(at);
	const groundPos = sample !== undefined ? sample.position : at;

	const segmentCount = 12;
	const ringColor = paletteColor(options?.palette, 1, FIRE_PALETTE);
	const emitterHost = acquirePart(Enum.PartType.Block);
	const flameEmitter = acquireEmitter();
	const rimEmitter = acquireEmitter();
	const segments: Array<RingSegment> = [];
	let stopStep: (() => void) | undefined;
	let decayThread: thread | undefined;

	const handle = registerEffect({ parts: segmentCount + 1, emitters: 2 }, (evicted) => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		if (decayThread !== undefined && decayThread !== coroutine.running()) {
			pcall(() => {
				task.cancel(decayThread as thread);
			});
		}
		decayThread = undefined;
		releaseEmitter(flameEmitter, evicted);
		releaseEmitter(rimEmitter, evicted);
		releasePart(emitterHost);
		for (const seg of segments) {
			releasePart(seg.part);
		}
		segments.clear();
	});

	// Invisible disc host lets 2 pooled emitters cover the entire ring circumference in native C++.
	emitterHost.Transparency = 1;
	emitterHost.Size = new Vector3(safeRadius * 2, 0.25, safeRadius * 2);
	emitterHost.CFrame = new CFrame(groundPos.add(new Vector3(0, 0.25, 0)));

	const sizeScale = math.clamp(wallHeight / 6, 0.7, 2.2);
	const flameLifeMax = motionDuration(0.55);

	flameEmitter.Texture = TEXTURES.fire;
	flameEmitter.Color = celColorSequence(options?.palette, FIRE_PALETTE);
	flameEmitter.LightEmission = 1;
	flameEmitter.LightInfluence = 0;
	flameEmitter.Brightness = 3.6;
	flameEmitter.Shape = Enum.ParticleEmitterShape.Disc;
	flameEmitter.ShapeStyle = Enum.ParticleEmitterShapeStyle.Surface;
	flameEmitter.ShapeInOut = Enum.ParticleEmitterShapeInOut.Outward;
	flameEmitter.EmissionDirection = Enum.NormalId.Top;
	flameEmitter.SpreadAngle = new Vector2(10, 10);
	flameEmitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 1.3 * sizeScale),
		new NumberSequenceKeypoint(0.2, 2.2 * sizeScale),
		new NumberSequenceKeypoint(0.72, 1.4 * sizeScale),
		new NumberSequenceKeypoint(1, 0.1 * sizeScale),
	]);
	flameEmitter.Squash = new NumberSequence(0.45, 0.7);
	flameEmitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.08),
		new NumberSequenceKeypoint(0.14, 0),
		new NumberSequenceKeypoint(0.74, 0.08),
		new NumberSequenceKeypoint(1, 1),
	]);
	flameEmitter.Lifetime = new NumberRange(motionDuration(0.38), flameLifeMax);
	// Disc+Surface shoots radially on Speed; keep Speed low and drive vertical wall rise via Acceleration.
	flameEmitter.Speed = new NumberRange(0.5, 2.2);
	flameEmitter.Acceleration = new Vector3(0, wallHeight * 7.5, 0);
	flameEmitter.Drag = 1.8;
	flameEmitter.RotSpeed = new NumberRange(-45, 45);
	flameEmitter.Rate = 0;
	flameEmitter.Enabled = true;
	flameEmitter.Parent = emitterHost;

	rimEmitter.Texture = TEXTURES.explosionSmoke;
	rimEmitter.Color = celColorSequence(undefined, SMOKE_PALETTE);
	rimEmitter.LightEmission = 0;
	rimEmitter.LightInfluence = 0.85;
	rimEmitter.Brightness = 1;
	rimEmitter.Shape = Enum.ParticleEmitterShape.Disc;
	rimEmitter.ShapeStyle = Enum.ParticleEmitterShapeStyle.Surface;
	rimEmitter.ShapeInOut = Enum.ParticleEmitterShapeInOut.Outward;
	rimEmitter.EmissionDirection = Enum.NormalId.Top;
	rimEmitter.SpreadAngle = new Vector2(14, 14);
	rimEmitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 1.1 * sizeScale),
		new NumberSequenceKeypoint(0.4, 2.4 * sizeScale),
		new NumberSequenceKeypoint(1, 3.2 * sizeScale),
	]);
	rimEmitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.55),
		new NumberSequenceKeypoint(0.3, 0.35),
		new NumberSequenceKeypoint(1, 1),
	]);
	rimEmitter.Lifetime = new NumberRange(motionDuration(0.45), motionDuration(0.8));
	rimEmitter.Speed = new NumberRange(0.8, 2.6);
	rimEmitter.Acceleration = new Vector3(0, wallHeight * 4.2, 0);
	rimEmitter.Drag = 2.2;
	rimEmitter.Rate = 0;
	rimEmitter.Enabled = true;
	rimEmitter.Parent = emitterHost;

	const chordWidth = (2 * math.pi * safeRadius) / segmentCount + 0.7;
	const baseRingHeight = math.clamp(wallHeight * 0.24, 0.9, 2.6);

	for (let i = 0; i < segmentCount; i += 1) {
		const angle = (i / segmentCount) * math.pi * 2;
		const px = groundPos.X + math.cos(angle) * safeRadius;
		const pz = groundPos.Z + math.sin(angle) * safeRadius;
		const segPart = acquirePart(Enum.PartType.Block);
		segPart.Material = Enum.Material.ForceField;
		segPart.Color = ringColor;
		segPart.Transparency = 0.15;
		segPart.Size = new Vector3(chordWidth, 0.15, 0.75);
		segPart.CFrame = new CFrame(px, groundPos.Y + 0.1, pz).mul(CFrame.Angles(0, -angle + math.pi * 0.5, 0));

		segments.push({
			part: segPart,
			basePos: new Vector3(px, groundPos.Y, pz),
			angle: -angle + math.pi * 0.5,
			width: chordWidth,
			phase: i * 1.7,
		});
	}

	const peakFlameRate = motionCount(math.clamp(math.floor(safeRadius * 5.2), 45, 110));
	const peakRimRate = motionCount(math.clamp(math.floor(safeRadius * 1.8), 16, 42));
	const riseSec = 0.3;
	const dieSec = math.min(0.45, total * 0.35);
	const holdEnd = math.max(riseSec, total - dieSec);

	let elapsed = 0;
	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= total) {
			flameEmitter.Enabled = false;
			flameEmitter.Rate = 0;
			rimEmitter.Enabled = false;
			rimEmitter.Rate = 0;
			for (const seg of segments) {
				seg.part.Transparency = 1;
			}
			stopStep = undefined;
			decayThread = task.delay(flameLifeMax + 0.25, () => {
				decayThread = undefined;
				handle.release(false);
			});
			return false;
		}

		let envelope = 1;
		if (elapsed < riseSec) {
			const u = elapsed / riseSec;
			envelope = 1 - (1 - u) * (1 - u) * (1 - u);
		} else if (elapsed > holdEnd) {
			const u = math.clamp((elapsed - holdEnd) / dieSec, 0, 1);
			envelope = 1 - u * u;
		}

		flameEmitter.Rate = peakFlameRate * envelope;
		rimEmitter.Rate = peakRimRate * envelope;

		for (const seg of segments) {
			const flicker = 0.88 + 0.22 * math.sin(elapsed * 22 + seg.phase);
			const curH = math.max(0.08, baseRingHeight * envelope * flicker);
			seg.part.Size = new Vector3(seg.width, curH, 0.75 * (0.5 + 0.5 * envelope));
			seg.part.CFrame = new CFrame(seg.basePos.add(new Vector3(0, curH * 0.5, 0))).mul(CFrame.Angles(0, seg.angle, 0));
			seg.part.Transparency = math.clamp(0.15 + (1 - envelope) * 0.85, 0, 1);
		}
		return true;
	});
}

interface SpikeItem {
	outer: WedgePart;
	inner: WedgePart;
	basePos: Vector3;
	yaw: number;
	tiltX: number;
	tiltZ: number;
	width: number;
	height: number;
	delay: number;
}

/** Cone-shaped flame spikes popping out of the ground at random points in a circle. */
export function groundSpikes(at: Vector3, radius: number, count: number, options?: ShapeOptions): void {
	const safeCount = motionCount(math.clamp(math.floor(count), 1, 12));
	const safeRadius = math.max(radius, 2);
	const totalLife = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.75), 0.24);
	const sample = sampleGround(at);
	const center = sample !== undefined ? sample.position : at;

	const coreColor = paletteColor(options?.palette, 0, FIRE_PALETTE);
	const outerColor = paletteColor(options?.palette, 1, FIRE_PALETTE);

	const spikes: Array<SpikeItem> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: safeCount * 2 }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const spike of spikes) {
			releaseWedge(spike.outer);
			releaseWedge(spike.inner);
		}
		spikes.clear();
	});

	for (let i = 0; i < safeCount; i += 1) {
		const angle = math.random() * math.pi * 2;
		const dist = math.sqrt(math.random()) * safeRadius * 0.92;
		const pos = new Vector3(center.X + math.cos(angle) * dist, center.Y, center.Z + math.sin(angle) * dist);

		const width = 0.85 + math.random() * 0.85;
		const height = 2.8 + math.random() * 4.0;
		const yaw = math.random() * math.pi * 2;
		const tiltX = math.rad((math.random() * 2 - 1) * 14);
		const tiltZ = math.rad((math.random() * 2 - 1) * 14);
		const delay = math.random() * math.min(0.18, totalLife * 0.25);

		const outer = acquireWedge();
		outer.Material = Enum.Material.Neon;
		outer.Color = outerColor;
		outer.Transparency = 1;

		const inner = acquireWedge();
		inner.Material = Enum.Material.Neon;
		inner.Color = coreColor;
		inner.Transparency = 1;

		spikes.push({
			outer,
			inner,
			basePos: pos,
			yaw,
			tiltX,
			tiltZ,
			width,
			height,
			delay,
		});
	}

	let elapsed = 0;
	const maxEnd = totalLife + 0.2;

	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= maxEnd) {
			handle.release(false);
			return false;
		}

		let anyVisible = false;
		for (const spike of spikes) {
			const localT = elapsed - spike.delay;
			if (localT < 0) {
				anyVisible = true;
				continue;
			}
			const u = math.clamp(localT / totalLife, 0, 1);
			if (u >= 1) {
				spike.outer.Transparency = 1;
				spike.inner.Transparency = 1;
				continue;
			}
			anyVisible = true;

			let grow = 1;
			let alpha = 1;
			if (u < 0.16) {
				const p = u / 0.16;
				grow = 1 - (1 - p) * (1 - p) * (1 - p);
			} else if (u < 0.58) {
				grow = 0.94 + 0.1 * math.sin(localT * 36);
			} else {
				const p = (u - 0.58) / 0.42;
				grow = math.max(0.05, 1 - p * p);
				alpha = 1 - p * p;
			}

			const curH = math.max(0.15, spike.height * grow);
			const curW = math.max(0.1, spike.width * (0.35 + 0.65 * grow));
			const baseCf = new CFrame(spike.basePos.add(new Vector3(0, curH * 0.46, 0))).mul(
				CFrame.Angles(spike.tiltX, spike.yaw, spike.tiltZ),
			);

			// Two crossed wedges rotated 90 deg form a readable 3D flame cone with a hot core.
			spike.outer.Size = new Vector3(curW * 0.52, curH, curW);
			spike.outer.CFrame = baseCf;
			spike.outer.Transparency = math.clamp(0.08 + (1 - alpha) * 0.92, 0, 1);

			spike.inner.Size = new Vector3(curW * 0.36, curH * 1.12, curW * 0.72);
			spike.inner.CFrame = baseCf.mul(CFrame.Angles(0, math.pi * 0.5, 0));
			spike.inner.Transparency = math.clamp(1 - alpha, 0, 1);
		}

		if (!anyVisible) {
			handle.release(false);
			return false;
		}
		return true;
	});
}

/** Glowing sphere that follows a position; for projectiles and heads. */
export function orb(
	radius: number,
	options?: { palette?: Palette },
): {
	part: BasePart;
	moveTo(at: CFrame): void;
	destroy(): void;
} {
	const safeRadius = math.max(radius, 0.25);
	const coreColor = paletteColor(options?.palette, 0, FIRE_PALETTE);
	const shellColor = paletteColor(options?.palette, 1, FIRE_PALETTE);

	const core = acquirePart(Enum.PartType.Ball);
	const shell = acquirePart(Enum.PartType.Ball);

	const handle = registerEffect({ parts: 2 }, () => {
		releasePart(core);
		releasePart(shell);
	});

	core.Material = Enum.Material.Neon;
	core.Color = coreColor;
	core.Transparency = 0;
	core.Size = Vector3.one.mul(safeRadius * 2);
	core.CFrame = CFrame.identity;

	shell.Material = Enum.Material.Neon;
	shell.Color = shellColor;
	shell.Transparency = 0.45;
	shell.Size = Vector3.one.mul(safeRadius * 2.42);
	shell.CFrame = CFrame.identity;

	return {
		part: core,
		moveTo(at: CFrame): void {
			if (!handle.isAlive()) {
				return;
			}
			core.CFrame = at;
			shell.CFrame = at;
			// Keep outer glow shell tracking any caller Size/Transparency animation on `part`.
			shell.Size = core.Size.mul(1.22);
			shell.Transparency = math.clamp(0.45 + core.Transparency * 0.55, 0, 1);
		},
		destroy(): void {
			handle.release(false);
		},
	};
}
