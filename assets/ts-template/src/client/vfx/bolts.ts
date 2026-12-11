import {
	acquireAttachment,
	acquireBeam,
	addStep,
	ELECTRIC_PALETTE,
	motionCount,
	motionDuration,
	paletteColor,
	registerEffect,
	releaseAttachment,
	releaseBeam,
	detailAt,
} from "./pool";
import { lightPulse } from "./screen";
import { sprite, strip, StripHandle } from "./sprites";
import { BoltOptions } from "./types";

function orthogonalBasis(dir: Vector3): LuaTuple<[Vector3, Vector3]> {
	const upRef = math.abs(dir.Y) > 0.92 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
	const right = dir.Cross(upRef).Unit;
	const up = right.Cross(dir).Unit;
	return $tuple(right, up);
}

function jitterPoints(
	from: Vector3,
	to: Vector3,
	segments: number,
	jitter: number,
	out: Array<Attachment>,
): void {
	const delta = to.sub(from);
	const dist = delta.Magnitude;
	const dir = dist > 0.0001 ? delta.Unit : new Vector3(0, -1, 0);
	const [right, up] = orthogonalBasis(dir);

	for (let i = 0; i <= segments; i += 1) {
		const t = i / segments;
		let pos = from.Lerp(to, t);
		if (i > 0 && i < segments) {
			// Taper jitter near endpoints so bolts stay pinned cleanly to start/target.
			const envelope = math.sin(t * math.pi);
			const ox = (math.random() * 2 - 1) * jitter * envelope;
			const oy = (math.random() * 2 - 1) * jitter * envelope;
			pos = pos.add(right.mul(ox)).add(up.mul(oy));
		}
		out[i].WorldPosition = pos;
	}
}

function configureCoreBeam(
	a0: Attachment,
	a1: Attachment,
	width: number,
	taper0: number,
	taper1: number,
	coreColor: Color3,
): Beam {
	const core = acquireBeam();
	core.Attachment0 = a0;
	core.Attachment1 = a1;
	core.Color = new ColorSequence(coreColor);
	core.Brightness = 4.2;
	core.LightEmission = 1;
	core.LightInfluence = 0;
	core.Transparency = new NumberSequence(0.15);
	core.Width0 = width * taper0;
	core.Width1 = width * taper1;
	core.ZOffset = 0.35;
	return core;
}

/** A jagged cel-shaded lightning bolt between two points (drawn bolt strips + thin hot core). */
export function bolt(from: Vector3, to: Vector3, options?: BoltOptions): void {
	if (detailAt(from) <= 0) {
		return;
	}
	const delta = to.sub(from);
	const dist = delta.Magnitude;
	if (dist < 0.05) {
		return;
	}

	const duration = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.24), 0.08);
	const width = math.max(options?.width !== undefined ? options.width : 0.55, 0.08);
	const jitter = options?.jitter !== undefined ? math.max(options.jitter, 0) : math.clamp(dist * 0.11, 0.8, 4.5);
	const branchCount = motionCount(math.clamp(math.floor(options?.branches !== undefined ? options.branches : 0), 0, 3), from);
	const segments = dist >= 28 ? 4 : dist >= 12 ? 3 : 2;
	const branchSegments = 1;

	const totalBeams = segments + branchCount * branchSegments;
	const coreColor = paletteColor(options?.palette, 0, ELECTRIC_PALETTE);
	const tintColor = paletteColor(options?.palette, 1, ELECTRIC_PALETTE).Lerp(coreColor, 0.55);
	// The drawn bolt occupies the inner band of the texture; widen the strip so the core matches `width`.
	const mainStripWidth = math.clamp(width * 5.2, 1.8, 15);
	const coreWidth = math.max(width * 0.42, 0.06);

	const mainAtts: Array<Attachment> = [];
	const branchAtts: Array<Attachment> = [];
	const branchRootIndices: Array<number> = [];
	const branchOffsets: Array<Vector3> = [];
	const coreBeams: Array<Beam> = [];
	const mainStrips: Array<StripHandle> = [];
	const branchStrips: Array<StripHandle> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ beams: totalBeams }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const s of mainStrips) {
			s.destroy();
		}
		mainStrips.clear();
		for (const s of branchStrips) {
			s.destroy();
		}
		branchStrips.clear();
		for (const b of coreBeams) {
			releaseBeam(b);
		}
		coreBeams.clear();
		for (const att of mainAtts) {
			releaseAttachment(att);
		}
		mainAtts.clear();
		for (const att of branchAtts) {
			releaseAttachment(att);
		}
		branchAtts.clear();
	});

	for (let i = 0; i <= segments; i += 1) {
		mainAtts.push(acquireAttachment());
	}
	for (let i = 0; i < segments; i += 1) {
		const t0 = 1 - (i / segments) * 0.2;
		const t1 = 1 - ((i + 1) / segments) * 0.2;
		coreBeams.push(configureCoreBeam(mainAtts[i], mainAtts[i + 1], coreWidth, t0, t1, coreColor));
	}

	const dir = delta.Unit;
	const [right, up] = orthogonalBasis(dir);
	for (let b = 0; b < branchCount; b += 1) {
		const rootIdx = math.clamp(math.floor(1 + (b + 0.5) * ((segments - 1) / math.max(branchCount, 1))), 1, segments - 1);
		branchRootIndices.push(rootIdx);

		const angle = math.random() * math.pi * 2;
		const branchLen = dist * (0.24 + math.random() * 0.16);
		const sideDir = right.mul(math.cos(angle)).add(up.mul(math.sin(angle))).add(dir.mul(0.55)).Unit;
		branchOffsets.push(sideDir.mul(branchLen));

		const tipAtt = acquireAttachment();
		branchAtts.push(tipAtt);
		coreBeams.push(configureCoreBeam(mainAtts[rootIdx], tipAtt, coreWidth * 0.55, 1, 0.25, coreColor));
	}

	// Build drawn bolt strips (2 chained strips on long bolts, 1 on short bolts).
	const stripSpans: Array<[number, number]> = [];
	if (segments >= 4) {
		stripSpans.push([0, 2]);
		stripSpans.push([2, 4]);
	} else {
		stripSpans.push([0, segments]);
	}

	for (let i = 0; i < stripSpans.size(); i += 1) {
		mainStrips.push(
			strip("bolt", from, to, mainStripWidth, {
				life: math.huge,
				tint: tintColor,
				brightness: 3.1,
				flip: math.random() < 0.5,
			}),
		);
	}
	for (let b = 0; b < branchCount; b += 1) {
		branchStrips.push(
			strip("bolt", from, to, mainStripWidth * 0.52, {
				life: math.huge,
				tint: tintColor,
				brightness: 2.7,
				flip: math.random() < 0.5,
			}),
		);
	}

	const reseed = (): void => {
		jitterPoints(from, to, segments, jitter, mainAtts);
		for (let i = 0; i < stripSpans.size(); i += 1) {
			const span = stripSpans[i];
			const p0 = mainAtts[span[0]].WorldPosition;
			const p1 = mainAtts[span[1]].WorldPosition;
			mainStrips[i].setEndpoints(p0, p1, mainStripWidth);
			mainStrips[i].setFlip(math.random() < 0.5);
		}
		for (let b = 0; b < branchCount; b += 1) {
			const rootPos = mainAtts[branchRootIndices[b]].WorldPosition;
			const tipPos = rootPos.add(branchOffsets[b]);
			branchAtts[b].WorldPosition = tipPos;
			branchStrips[b].setEndpoints(rootPos, tipPos, mainStripWidth * 0.52);
			branchStrips[b].setFlip(math.random() < 0.5);
		}
	};

	reseed();
	lightPulse(to, math.clamp(dist * 0.45, 16, 44), math.min(duration * 1.15, 0.36), options?.palette);

	const flickers = 3;
	const flickerInterval = duration / flickers;
	let nextFlicker = flickerInterval;
	let elapsed = 0;

	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= duration) {
			handle.release(false);
			return false;
		}
		if (elapsed >= nextFlicker) {
			nextFlicker += flickerInterval;
			reseed();
		}
		const t = math.clamp(elapsed / duration, 0, 1);
		const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
		const trans = math.clamp(1 - fade, 0, 1);
		const coreTrans = new NumberSequence(math.clamp(0.15 + trans * 0.85, 0, 1));
		for (const b of coreBeams) {
			b.Transparency = coreTrans;
		}
		for (const s of mainStrips) {
			s.setTransparency(trans);
		}
		for (const s of branchStrips) {
			s.setTransparency(math.clamp(trans + 0.1, 0, 1));
		}
		return true;
	});
}

function randomSurfaceOffset(halfSize: Vector3): Vector3 {
	const face = math.random(1, 6);
	const rx = (math.random() * 2 - 1) * halfSize.X;
	const ry = (math.random() * 2 - 1) * halfSize.Y;
	const rz = (math.random() * 2 - 1) * halfSize.Z;
	const pad = 0.22;
	if (face === 1) return new Vector3(halfSize.X + pad, ry, rz);
	if (face === 2) return new Vector3(-(halfSize.X + pad), ry, rz);
	if (face === 3) return new Vector3(rx, halfSize.Y + pad, rz);
	if (face === 4) return new Vector3(rx, -(halfSize.Y + pad), rz);
	if (face === 5) return new Vector3(rx, ry, halfSize.Z + pad);
	return new Vector3(rx, ry, -(halfSize.Z + pad));
}

function spawnSurfaceArc(part: BasePart, options?: BoltOptions): void {
	if (part.Parent === undefined) {
		return;
	}
	const arcDuration = motionDuration(0.13);
	const segments = 3;
	const width = math.max(options?.width !== undefined ? options.width : 0.12, 0.05);
	const jitter = options?.jitter !== undefined ? options.jitter : 0.45;
	const coreColor = paletteColor(options?.palette, 0, ELECTRIC_PALETTE);

	const atts: Array<Attachment> = [];
	const coreBeams: Array<Beam> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ beams: segments }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const b of coreBeams) {
			releaseBeam(b);
		}
		coreBeams.clear();
		for (const att of atts) {
			releaseAttachment(att);
		}
		atts.clear();
	});

	for (let i = 0; i <= segments; i += 1) {
		atts.push(acquireAttachment());
	}
	for (let i = 0; i < segments; i += 1) {
		coreBeams.push(configureCoreBeam(atts[i], atts[i + 1], width * 0.75, 1, 1, coreColor));
	}

	const half = part.Size.mul(0.5);
	const localPoints: Array<Vector3> = [];
	const buildLocal = (): void => {
		localPoints.clear();
		const p0 = randomSurfaceOffset(half);
		const pEnd = randomSurfaceOffset(half);
		for (let i = 0; i <= segments; i += 1) {
			const u = i / segments;
			let p = p0.Lerp(pEnd, u);
			if (i > 0 && i < segments) {
				const outDir = p.Magnitude > 0.01 ? p.Unit : new Vector3(0, 1, 0);
				p = p
					.add(outDir.mul(0.25 + math.random() * jitter * 0.6))
					.add(
						new Vector3(
							(math.random() * 2 - 1) * jitter,
							(math.random() * 2 - 1) * jitter,
							(math.random() * 2 - 1) * jitter,
						),
					);
			}
			localPoints.push(p);
		}
	};

	const syncToPart = (): void => {
		const cf = part.CFrame;
		for (let i = 0; i <= segments; i += 1) {
			atts[i].WorldPosition = cf.PointToWorldSpace(localPoints[i]);
		}
	};

	buildLocal();
	syncToPart();

	let elapsed = 0;
	let flickered = false;
	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= arcDuration || part.Parent === undefined) {
			handle.release(false);
			return false;
		}
		if (!flickered && elapsed >= arcDuration * 0.5) {
			flickered = true;
			buildLocal();
		}
		syncToPart();
		const t = math.clamp(elapsed / arcDuration, 0, 1);
		const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
		const coreTrans = new NumberSequence(math.clamp(1 - fade, 0, 1));
		for (const b of coreBeams) {
			b.Transparency = coreTrans;
		}
		return true;
	});
}

/** Small cel-shaded electric arcs crawling on a part's surface (charge). */
export function arcs(part: BasePart, duration: number, options?: BoltOptions): void {
	if (duration <= 0 || part.Parent === undefined) {
		return;
	}
	const total = motionDuration(duration);
	const interval = motionDuration(0.09);
	const tint = paletteColor(options?.palette, 0, ELECTRIC_PALETTE);
	let elapsed = 0;
	let accum = interval;
	let tickCount = 0;

	addStep((dt) => {
		if (part.Parent === undefined) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= total) {
			return false;
		}
		accum += dt;
		if (accum >= interval) {
			accum = 0;
			tickCount += 1;
			spawnSurfaceArc(part, options);
			if (tickCount % 2 === 1) {
				const half = part.Size.mul(0.5);
				const worldPos = part.CFrame.PointToWorldSpace(randomSurfaceOffset(half));
				sprite("electric", worldPos, {
					size: math.clamp(part.Size.Magnitude * 0.65, 1.8, 3.6),
					life: motionDuration(0.14),
					flickerInterval: 0.05,
					rotation: math.random() * 360,
					fadeOut: 0.35,
					tint,
					brightness: 3.3,
				});
			}
		}
		return true;
	});
}
