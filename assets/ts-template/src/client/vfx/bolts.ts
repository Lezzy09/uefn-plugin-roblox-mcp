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
} from "./pool";
import { lightPulse } from "./screen";
import { BoltOptions } from "./types";

interface BeamPair {
	core: Beam;
	glow: Beam;
	coreWidth: number;
	glowWidth: number;
}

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

function configureBoltPair(
	a0: Attachment,
	a1: Attachment,
	width: number,
	taper0: number,
	taper1: number,
	coreColor: Color3,
	glowColor: Color3,
): BeamPair {
	const core = acquireBeam();
	core.Attachment0 = a0;
	core.Attachment1 = a1;
	core.Color = new ColorSequence(coreColor);
	core.Brightness = 4.6;
	core.LightEmission = 1;
	core.LightInfluence = 0;
	core.Transparency = new NumberSequence(0);
	core.Width0 = width * taper0;
	core.Width1 = width * taper1;
	core.ZOffset = 0.4;

	const glow = acquireBeam();
	glow.Attachment0 = a0;
	glow.Attachment1 = a1;
	glow.Color = new ColorSequence(glowColor);
	glow.Brightness = 2.6;
	glow.LightEmission = 1;
	glow.LightInfluence = 0;
	glow.Transparency = new NumberSequence(0.42);
	glow.Width0 = width * taper0 * 2.8;
	glow.Width1 = width * taper1 * 2.8;
	glow.ZOffset = 0;

	return {
		core,
		glow,
		coreWidth: width,
		glowWidth: width * 2.8,
	};
}

/** A jagged lightning bolt between two points, with a flash of light. */
export function bolt(from: Vector3, to: Vector3, options?: BoltOptions): void {
	const delta = to.sub(from);
	const dist = delta.Magnitude;
	if (dist < 0.05) {
		return;
	}

	const duration = math.max(motionDuration(options?.duration !== undefined ? options.duration : 0.24), 0.08);
	const width = math.max(options?.width !== undefined ? options.width : 0.55, 0.08);
	const jitter = options?.jitter !== undefined ? math.max(options.jitter, 0) : math.clamp(dist * 0.11, 0.8, 4.5);
	const branchCount = motionCount(math.clamp(math.floor(options?.branches !== undefined ? options.branches : 0), 0, 3));
	const segments = math.clamp(math.floor(dist / 7) + 3, 4, 8);
	const branchSegments = 2;

	const totalBeams = (segments + branchCount * branchSegments) * 2;
	const coreColor = paletteColor(options?.palette, 0, ELECTRIC_PALETTE);
	const glowColor = paletteColor(options?.palette, 1, ELECTRIC_PALETTE);

	const mainAtts: Array<Attachment> = [];
	const branchAtts: Array<Array<Attachment>> = [];
	const branchRootIndices: Array<number> = [];
	const branchOffsets: Array<Vector3> = [];
	const beamPairs: Array<BeamPair> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ beams: totalBeams }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const pair of beamPairs) {
			releaseBeam(pair.core);
			releaseBeam(pair.glow);
		}
		beamPairs.clear();
		for (const att of mainAtts) {
			releaseAttachment(att);
		}
		mainAtts.clear();
		for (const list of branchAtts) {
			for (const att of list) {
				releaseAttachment(att);
			}
		}
		branchAtts.clear();
	});

	for (let i = 0; i <= segments; i += 1) {
		mainAtts.push(acquireAttachment());
	}
	for (let i = 0; i < segments; i += 1) {
		const t0 = 1 - (i / segments) * 0.22;
		const t1 = 1 - ((i + 1) / segments) * 0.22;
		beamPairs.push(configureBoltPair(mainAtts[i], mainAtts[i + 1], width, t0, t1, coreColor, glowColor));
	}

	const dir = delta.Unit;
	const [right, up] = orthogonalBasis(dir);
	for (let b = 0; b < branchCount; b += 1) {
		const rootIdx = math.clamp(math.floor(1 + (b + 0.5) * ((segments - 1) / math.max(branchCount, 1))), 1, segments - 1);
		branchRootIndices.push(rootIdx);

		const angle = math.random() * math.pi * 2;
		const branchLen = dist * (0.22 + math.random() * 0.16);
		const sideDir = right.mul(math.cos(angle)).add(up.mul(math.sin(angle))).add(dir.mul(0.55)).Unit;
		branchOffsets.push(sideDir.mul(branchLen));

		const list: Array<Attachment> = [];
		for (let k = 0; k < branchSegments; k += 1) {
			list.push(acquireAttachment());
		}
		branchAtts.push(list);

		let prevAtt = mainAtts[rootIdx];
		for (let k = 0; k < branchSegments; k += 1) {
			const curAtt = list[k];
			const bWidth = width * 0.55;
			const t0 = 1 - (k / branchSegments) * 0.7;
			const t1 = 1 - ((k + 1) / branchSegments) * 0.7;
			beamPairs.push(configureBoltPair(prevAtt, curAtt, bWidth, t0, t1, coreColor, glowColor));
			prevAtt = curAtt;
		}
	}

	const reseed = (): void => {
		jitterPoints(from, to, segments, jitter, mainAtts);
		for (let b = 0; b < branchCount; b += 1) {
			const rootPos = mainAtts[branchRootIndices[b]].WorldPosition;
			const tipPos = rootPos.add(branchOffsets[b]);
			const list = branchAtts[b];
			const bJitter = jitter * 0.55;
			for (let k = 0; k < branchSegments; k += 1) {
				const u = (k + 1) / branchSegments;
				let p = rootPos.Lerp(tipPos, u);
				if (k < branchSegments - 1) {
					p = p.add(
						new Vector3(
							(math.random() * 2 - 1) * bJitter,
							(math.random() * 2 - 1) * bJitter,
							(math.random() * 2 - 1) * bJitter,
						),
					);
				}
				list[k].WorldPosition = p;
			}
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
		const coreTrans = new NumberSequence(math.clamp(1 - fade, 0, 1));
		const glowTrans = new NumberSequence(math.clamp(0.42 + (1 - fade) * 0.58, 0, 1));
		for (const pair of beamPairs) {
			pair.core.Transparency = coreTrans;
			pair.glow.Transparency = glowTrans;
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
	const arcDuration = motionDuration(0.12);
	const segments = 3;
	const width = math.max(options?.width !== undefined ? options.width : 0.14, 0.05);
	const jitter = options?.jitter !== undefined ? options.jitter : 0.45;
	const coreColor = paletteColor(options?.palette, 0, ELECTRIC_PALETTE);
	const glowColor = paletteColor(options?.palette, 1, ELECTRIC_PALETTE);

	const atts: Array<Attachment> = [];
	const beamPairs: Array<BeamPair> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ beams: segments * 2 }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const pair of beamPairs) {
			releaseBeam(pair.core);
			releaseBeam(pair.glow);
		}
		beamPairs.clear();
		for (const att of atts) {
			releaseAttachment(att);
		}
		atts.clear();
	});

	for (let i = 0; i <= segments; i += 1) {
		atts.push(acquireAttachment());
	}
	for (let i = 0; i < segments; i += 1) {
		beamPairs.push(configureBoltPair(atts[i], atts[i + 1], width, 1, 1, coreColor, glowColor));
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
				// Push intermediate knots outward from part center so arcs crawl outside the mesh.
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
		const glowTrans = new NumberSequence(math.clamp(0.45 + (1 - fade) * 0.55, 0, 1));
		for (const pair of beamPairs) {
			pair.core.Transparency = coreTrans;
			pair.glow.Transparency = glowTrans;
		}
		return true;
	});
}

/** Small bolts crawling on a part's surface (charge). */
export function arcs(part: BasePart, duration: number, options?: BoltOptions): void {
	if (duration <= 0 || part.Parent === undefined) {
		return;
	}
	const total = motionDuration(duration);
	const interval = motionDuration(0.085);
	let elapsed = 0;
	let accum = interval;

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
			spawnSurfaceArc(part, options);
		}
		return true;
	});
}
