import { sampleGround } from "./ground";
import { burst } from "./particles";
import {
	acquireEmitter,
	acquirePart,
	addStep,
	celColorSequence,
	FIRE_PALETTE,
	motionCount,
	motionDuration,
	paletteColor,
	registerEffect,
	releaseEmitter,
	releasePart,
	SMOKE_PALETTE,
	TEXTURES,
	detailAt,
} from "./pool";
import { lightPulse } from "./screen";
import { groundSprite, sprite, SpriteHandle } from "./sprites";
import { Palette, ShapeOptions } from "./types";

/** Cel-shaded explosion dome: big explosion flipbook sprite with a ForceField rim glow. */
export function dome(at: Vector3, radius: number, options?: ShapeOptions): void {
	const safeRadius = math.max(radius, 1);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.78), 0.16);
	const rimColor = paletteColor(options?.palette, 2, FIRE_PALETTE);

	const shell = acquirePart(Enum.PartType.Ball);
// Centre high enough that the ground does not slice the drawing.
	const explosionSprite = sprite("explosion", at.add(new Vector3(0, safeRadius * 0.85, 0)), {
		size: safeRadius * 2.25,
		frames: [1, 15],
		fps: 15 / total,
		life: total,
		grow: 1.12,
		fadeOut: 0.18,
		brightness: 2.6,
		flip: math.random() < 0.5,
	});
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: 1 }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		explosionSprite.destroy();
		releasePart(shell);
	});

	// ForceField shell provides the bright fiery rim glow around the explosion flipbook.
	shell.Material = Enum.Material.ForceField;
	shell.Color = rimColor;
	shell.Transparency = 0.08;
	shell.CFrame = new CFrame(at);
	shell.Size = Vector3.one.mul(safeRadius * 0.24);

	lightPulse(at.add(new Vector3(0, safeRadius * 0.35, 0)), safeRadius * 2.6, total * 0.75, options?.palette);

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

		let scale = 1;
		if (t < 0.32) {
			const u = t / 0.32;
			const inv = 1 - u;
			scale = 0.12 + 0.88 * (1 - inv * inv * inv * inv);
		} else if (t < 0.52) {
			const u = (t - 0.32) / 0.2;
			scale = 1 + u * 0.06;
		} else {
			const u = (t - 0.52) / 0.48;
			scale = 1.06 + u * 0.12;
		}

		shell.Size = Vector3.one.mul(shellDiameter * scale);
		// The rim only flashes with the blast; a lingering shell reads as a dark bowl.
		shell.Transparency = math.clamp(0.25 + t / 0.4, 0, 1);
		return true;
	});
}

/** Flat cel-shaded shockwave ring racing outwards on the ground. */
export function shockwave(at: Vector3, radius: number, options?: ShapeOptions): void {
	const safeRadius = math.max(radius, 2);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.48), 0.12);
	const sample = sampleGround(at);
	const groundPos = sample !== undefined ? sample.position : at;

	const coreColor = paletteColor(options?.palette, 0, FIRE_PALETTE);
	const outerColor = paletteColor(options?.palette, 1, FIRE_PALETTE);

	const ringSprite = groundSprite("ring", groundPos, safeRadius * 0.14, {
		life: total,
		rotation: math.random() * 360,
		spin: 42,
		tint: coreColor.Lerp(outerColor, 0.3),
		brightness: 2.6,
		fadeOut: 0.55,
	});

	let stopStep: (() => void) | undefined;
	const handle = registerEffect({}, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		ringSprite.destroy();
	});

	burst("dust", groundPos.add(new Vector3(0, 0.45, 0)), {
		count: 14,
		scale: math.clamp(safeRadius / 14, 0.7, 2.2),
	});

	const targetDiameter = safeRadius * 2.1;
	let elapsed = 0;

	stopStep = addStep((dt) => {
		if (!handle.isAlive() || !ringSprite.isAlive()) {
			handle.release(false);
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
		const diameter = math.max(0.5, targetDiameter * (0.12 + 0.88 * grow));
		ringSprite.setSize(diameter);
		return true;
	});
}

interface RingFlame {
	handle: SpriteHandle;
	basePos: Vector3;
	width: number;
	height: number;
	phase: number;
}

/** Wall of cel-shaded fire billboards on a circle, base on the ground, rising and looping out of phase. */
export function fireRing(at: Vector3, radius: number, options?: ShapeOptions & { height?: number }): void {
	const safeRadius = math.max(radius, 3);
	const wallHeight = math.max(options?.height !== undefined ? options.height : 8, 2);
	const total = math.max(motionDuration(options?.duration !== undefined ? options.duration : 3.0), 0.7);
	const sample = sampleGround(at);
	const groundPos = sample !== undefined ? sample.position : at;

	const flameCount = motionCount(math.clamp(math.floor(safeRadius * 0.78), 14, 24), at);
	const emitterHost = acquirePart(Enum.PartType.Block);
	const flameEmitter = acquireEmitter();
	const rimEmitter = acquireEmitter();
	const flames: Array<RingFlame> = [];
	let stopStep: (() => void) | undefined;
	let decayThread: thread | undefined;

	const handle = registerEffect({ parts: 1, emitters: 2 }, (evicted) => {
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
		for (const item of flames) {
			item.handle.destroy();
		}
		flames.clear();
		releaseEmitter(flameEmitter, evicted);
		releaseEmitter(rimEmitter, evicted);
		releasePart(emitterHost);
	});

	// Secondary disc emitters add soft glow and smoke volume behind the cel-shaded flame wall.
	emitterHost.Transparency = 1;
	emitterHost.Size = new Vector3(safeRadius * 2, 0.25, safeRadius * 2);
	emitterHost.CFrame = new CFrame(groundPos.add(new Vector3(0, 0.25, 0)));

	const sizeScale = math.clamp(wallHeight / 6, 0.7, 2.2);
	const flameLifeMax = motionDuration(0.5);

	flameEmitter.Texture = TEXTURES.fire;
	flameEmitter.Color = celColorSequence(options?.palette, FIRE_PALETTE);
	flameEmitter.LightEmission = 1;
	flameEmitter.LightInfluence = 0;
	flameEmitter.Brightness = 2.6;
	flameEmitter.Shape = Enum.ParticleEmitterShape.Disc;
	flameEmitter.ShapeStyle = Enum.ParticleEmitterShapeStyle.Surface;
	flameEmitter.ShapeInOut = Enum.ParticleEmitterShapeInOut.Outward;
	flameEmitter.EmissionDirection = Enum.NormalId.Top;
	flameEmitter.SpreadAngle = new Vector2(10, 10);
	flameEmitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 1.0 * sizeScale),
		new NumberSequenceKeypoint(0.2, 1.6 * sizeScale),
		new NumberSequenceKeypoint(0.72, 1.0 * sizeScale),
		new NumberSequenceKeypoint(1, 0.1 * sizeScale),
	]);
	flameEmitter.Squash = new NumberSequence(0.4, 0.65);
	flameEmitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.3),
		new NumberSequenceKeypoint(0.2, 0.22),
		new NumberSequenceKeypoint(0.75, 0.42),
		new NumberSequenceKeypoint(1, 1),
	]);
	flameEmitter.Lifetime = new NumberRange(motionDuration(0.35), flameLifeMax);
	flameEmitter.Speed = new NumberRange(0.5, 2.0);
	flameEmitter.Acceleration = new Vector3(0, wallHeight * 6.5, 0);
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
		new NumberSequenceKeypoint(0, 1.0 * sizeScale),
		new NumberSequenceKeypoint(0.4, 2.1 * sizeScale),
		new NumberSequenceKeypoint(1, 2.8 * sizeScale),
	]);
	rimEmitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.62),
		new NumberSequenceKeypoint(0.3, 0.45),
		new NumberSequenceKeypoint(1, 1),
	]);
	rimEmitter.Lifetime = new NumberRange(motionDuration(0.45), motionDuration(0.75));
	rimEmitter.Speed = new NumberRange(0.8, 2.4);
	rimEmitter.Acceleration = new Vector3(0, wallHeight * 3.8, 0);
	rimEmitter.Drag = 2.2;
	rimEmitter.Rate = 0;
	rimEmitter.Enabled = true;
	rimEmitter.Parent = emitterHost;

	const chordWidth = (2 * math.pi * safeRadius) / flameCount;
	const billboardWidth = math.max(chordWidth * 1.48, wallHeight * 0.55);

	for (let i = 0; i < flameCount; i += 1) {
		const angle = (i / flameCount) * math.pi * 2;
		const px = groundPos.X + math.cos(angle) * safeRadius;
		const pz = groundPos.Z + math.sin(angle) * safeRadius;
		const basePos = new Vector3(px, groundPos.Y, pz);
		const heightVar = wallHeight * (0.85 + ((i * 37) % 10) * 0.036);
		const widthVar = billboardWidth * (0.9 + ((i * 19) % 5) * 0.05);

		const flameSprite = sprite("fire", basePos.add(new Vector3(0, 0.2, 0)), {
			size: new Vector2(widthVar * 0.5, 0.2),
			fps: 22 + (i % 5),
			loop: true,
			startFrame: (i * 5) % 16,
			life: math.huge,
			brightness: 2.5,
			flip: i % 2 === 1,
		});

		flames.push({
			handle: flameSprite,
			basePos,
			width: widthVar,
			height: heightVar,
			phase: i * 1.7,
		});
	}

	const peakFlameRate = motionCount(math.clamp(math.floor(safeRadius * 2.1), 18, 46), at);
	const peakRimRate = motionCount(math.clamp(math.floor(safeRadius * 1.1), 10, 26), at);
	const riseSec = 0.24;
	const dieSec = math.min(0.48, total * 0.35);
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
			for (const item of flames) {
				item.handle.destroy();
			}
			flames.clear();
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

		for (const item of flames) {
			if (!item.handle.isAlive()) {
				continue;
			}
			const flicker = 0.92 + 0.14 * math.sin(elapsed * 20 + item.phase);
			const curH = math.max(0.2, item.height * envelope * flicker);
			const curW = math.max(0.2, item.width * (0.55 + 0.45 * envelope));
			item.handle.setSize(new Vector2(curW, curH));
			item.handle.moveTo(item.basePos.add(new Vector3(0, curH * 0.44, 0)));
			item.handle.setTransparency(math.clamp((1 - envelope) * 0.95, 0, 1));
		}
		return true;
	});
}

interface SpikeItem {
	handle: SpriteHandle;
	basePos: Vector3;
	width: number;
	height: number;
	delay: number;
	phase: number;
}

/** Tall narrow cel-shaded flame variants popping out of the ground with overshoot. */
export function groundSpikes(at: Vector3, radius: number, count: number, options?: ShapeOptions): void {
	if (detailAt(at) <= 0) {
		return;
	}
	const safeCount = motionCount(math.clamp(math.floor(count), 1, 14), at);
	const safeRadius = math.max(radius, 2);
	const totalLife = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.75), 0.24);
	const sample = sampleGround(at);
	const center = sample !== undefined ? sample.position : at;

	const spikes: Array<SpikeItem> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({}, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const spike of spikes) {
			spike.handle.destroy();
		}
		spikes.clear();
	});

	for (let i = 0; i < safeCount; i += 1) {
		const angle = math.random() * math.pi * 2;
		const dist = math.sqrt(math.random()) * safeRadius * 0.92;
		const pos = new Vector3(center.X + math.cos(angle) * dist, center.Y, center.Z + math.sin(angle) * dist);

		const width = 2.2 + math.random() * 1.9;
		const height = 5.2 + math.random() * 4.8;
		const delay = math.random() * math.min(0.18, totalLife * 0.25);

		const sp = sprite("flames", pos, {
			size: new Vector2(width * 0.3, 0.2),
			randomFrame: true,
			life: math.huge,
			rotation: (math.random() * 2 - 1) * 11,
			flip: math.random() < 0.5,
			brightness: 2.6,
			transparency: 1,
		});

		spikes.push({
			handle: sp,
			basePos: pos,
			width,
			height,
			delay,
			phase: i * 2.3,
		});
	}

	let elapsed = 0;
	const maxEnd = totalLife + 0.22;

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
			if (!spike.handle.isAlive()) {
				continue;
			}
			const localT = elapsed - spike.delay;
			if (localT < 0) {
				anyVisible = true;
				continue;
			}
			const u = math.clamp(localT / totalLife, 0, 1);
			if (u >= 1) {
				spike.handle.setTransparency(1);
				continue;
			}
			anyVisible = true;

			let grow = 1;
			let alpha = 1;
			if (u < 0.18) {
				// Back-out overshoot: snaps quickly above 1.0x then settles.
				const p = u / 0.18;
				const pm1 = p - 1;
				grow = 1 + 2.7 * pm1 * pm1 * pm1 + 1.7 * pm1 * pm1;
				alpha = math.clamp(p * 3, 0, 1);
			} else if (u < 0.6) {
				grow = 0.96 + 0.08 * math.sin(localT * 30 + spike.phase);
			} else {
				const p = (u - 0.6) / 0.4;
				grow = math.max(0.1, 1 - p * p * 0.85);
				alpha = 1 - p * p;
			}

			const curH = math.max(0.2, spike.height * grow);
			const curW = math.max(0.2, spike.width * (0.45 + 0.55 * math.min(grow, 1.1)));
			spike.handle.setSize(new Vector2(curW, curH));
			spike.handle.moveTo(spike.basePos.add(new Vector3(0, curH * 0.44, 0)));
			spike.handle.setTransparency(math.clamp(1 - alpha, 0, 1));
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
			shell.Size = core.Size.mul(1.22);
			shell.Transparency = math.clamp(0.45 + core.Transparency * 0.55, 0, 1);
		},
		destroy(): void {
			handle.release(false);
		},
	};
}
