import { RunService } from "@rbxts/services";
import { playSfxAt } from "../fx/sfx";
import {
	aura,
	Aura,
	burst,
	crater,
	debris,
	dome,
	fireRing,
	fovPunch,
	groundSpikes,
	lightPulse,
	orb,
	Palette,
	screenTint,
	shake,
	shockwave,
	speedLines,
	timeline,
} from "../vfx";
import { getCasterRig, isLivePart, resolveGround } from "./rig";

const DRAGON_CORE: Palette = ["#FFFFFF", "#FFF29C", "#FF9A1F"];
const DRAGON_HEAD: Palette = ["#FFFFFF", "#FFF199", "#FF8A18"];
const DRAGON_BODY: Palette = ["#FFF08A", "#FF7B14", "#C8240E"];
const DRAGON_DARK: Palette = ["#1A0A08", "#2B100C"];
const DRAGON_SMOKE: Palette = ["#3A1E18", "#181014"];

const SEGMENT_COUNT = 16;
const SPLINE_SAMPLES = 96;
const FLIGHT_START = 0.45;
const IMPACT_TIME = 1.75;
const FLIGHT_DURATION = IMPACT_TIME - FLIGHT_START;

type LiveAura = Aura & { setIntensity(intensity: number): void };

interface DragonOrb {
	readonly part: BasePart;
	moveTo(at: CFrame): void;
	destroy(): void;
}

interface DragonSegment {
	readonly body: DragonOrb;
	readonly flame: LiveAura;
	readonly extraInstances: Array<Instance>;
	emerged: boolean;
	retired: boolean;
}

interface ArcTable {
	readonly points: Array<Vector3>;
	readonly lengths: Array<number>;
	readonly totalLength: number;
}

function catmullRom(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number): Vector3 {
	const t2 = t * t;
	const t3 = t2 * t;
	const term1 = p1.mul(2);
	const term2 = p2.sub(p0).mul(t);
	const term3 = p0.mul(2).sub(p1.mul(5)).add(p2.mul(4)).sub(p3).mul(t2);
	const term4 = p0.mul(-1).add(p1.mul(3)).sub(p2.mul(3)).add(p3).mul(t3);
	return term1.add(term2).add(term3).add(term4).mul(0.5);
}

/** Pre-samples a Catmull-Rom spline into an arc-length table so segments keep uniform spacing. */
function buildArcTable(controlPoints: ReadonlyArray<Vector3>, sampleCount: number): ArcTable {
	const segCount = controlPoints.size() - 3;
	const points: Array<Vector3> = [];
	const lengths: Array<number> = [];
	let total = 0;

	for (let i = 0; i <= sampleCount; i += 1) {
		const u = (i / sampleCount) * segCount;
		const segIdx = math.clamp(math.floor(u), 0, segCount - 1);
		const localT = math.clamp(u - segIdx, 0, 1);
		const pt = catmullRom(
			controlPoints[segIdx],
			controlPoints[segIdx + 1],
			controlPoints[segIdx + 2],
			controlPoints[segIdx + 3],
			localT,
		);
		if (i > 0) {
			total += pt.sub(points[i - 1]).Magnitude;
		}
		points.push(pt);
		lengths.push(total);
	}

	return { points, lengths, totalLength: total };
}

function sampleArc(arc: ArcTable, dist: number): Vector3 {
	if (dist <= 0) {
		return arc.points[0];
	}
	if (dist >= arc.totalLength) {
		return arc.points[arc.points.size() - 1];
	}
	let low = 0;
	let high = arc.lengths.size() - 1;
	while (low + 1 < high) {
		const mid = math.floor((low + high) * 0.5);
		if (arc.lengths[mid] <= dist) {
			low = mid;
		} else {
			high = mid;
		}
	}
	const span = arc.lengths[high] - arc.lengths[low];
	const alpha = span > 1e-4 ? (dist - arc.lengths[low]) / span : 0;
	return arc.points[low].Lerp(arc.points[high], alpha);
}

/** Fast burst out of the ground, brief hang along the high S-curve, explosive acceleration on dive. */
function headProgress(u: number): number {
	if (u <= 0) {
		return 0;
	}
	if (u < 0.35) {
		const t = u / 0.35;
		const easeOut = 1 - (1 - t) * (1 - t);
		return 0.38 * easeOut;
	}
	if (u < 0.72) {
		const t = (u - 0.35) / 0.37;
		return 0.38 + 0.26 * t;
	}
	if (u <= 1) {
		const t = (u - 0.72) / 0.28;
		return 0.64 + 0.36 * t * t;
	}
	// Continue plunging smoothly after impact so the tail whips into the explosion.
	return 1 + (u - 1) * 1.6;
}

function segmentRadius(index: number): number {
	if (index === 0) {
		return 2.35;
	}
	const t = index / (SEGMENT_COUNT - 1);
	return 1.85 - t * 1.4;
}

function attachHeadTrail(part: BasePart, radius: number): Array<Instance> {
	const attTop = new Instance("Attachment");
	attTop.Name = "DragonTrailTop";
	attTop.Position = new Vector3(0, radius * 0.7, 0);
	attTop.Parent = part;

	const attBottom = new Instance("Attachment");
	attBottom.Name = "DragonTrailBottom";
	attBottom.Position = new Vector3(0, -radius * 0.7, 0);
	attBottom.Parent = part;

	const trail = new Instance("Trail");
	trail.Name = "DragonHeadTrail";
	trail.Attachment0 = attTop;
	trail.Attachment1 = attBottom;
	trail.Texture = "rbxasset://textures/glow.png";
	trail.Enabled = false;
	trail.FaceCamera = true;
	trail.LightEmission = 1;
	trail.LightInfluence = 0;
	trail.Lifetime = 0.35;
	trail.MinLength = 0.2;
	trail.Color = new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromHex("#FFFFFF")),
		new ColorSequenceKeypoint(0.28, Color3.fromHex("#FFD23F")),
		new ColorSequenceKeypoint(0.72, Color3.fromHex("#FF5E14")),
		new ColorSequenceKeypoint(1, Color3.fromHex("#B81D0A")),
	]);
	trail.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0),
		new NumberSequenceKeypoint(0.65, 0.25),
		new NumberSequenceKeypoint(1, 1),
	]);
	trail.WidthScale = new NumberSequence([
		new NumberSequenceKeypoint(0, 1.35),
		new NumberSequenceKeypoint(0.5, 0.85),
		new NumberSequenceKeypoint(1, 0),
	]);
	trail.Parent = part;

	return [trail, attTop, attBottom];
}

function retireSegment(seg: DragonSegment): void {
	if (seg.retired) {
		return;
	}
	seg.retired = true;
	seg.flame.stop();
	for (const inst of seg.extraInstances) {
		inst.Destroy();
	}
	seg.extraInstances.clear();
	seg.body.destroy();
}

export function play(caster: Player, origin: CFrame, aim: Vector3): void {
	const startGround = resolveGround(origin.Position, origin.Position.Y - 3);
	const impactPos = resolveGround(aim, startGround.Y);

	const rawFlat = new Vector3(impactPos.X - startGround.X, 0, impactPos.Z - startGround.Z);
	const fallbackFlat = new Vector3(origin.LookVector.X, 0, origin.LookVector.Z);
	const fwd =
		rawFlat.Magnitude > 1.5
			? rawFlat.Unit
			: fallbackFlat.Magnitude > 0.05
				? fallbackFlat.Unit
				: new Vector3(0, 0, -1);
	const up = new Vector3(0, 1, 0);
	const right = fwd.Cross(up).Unit;

	const dist = math.max(rawFlat.Magnitude, 18);
	const arcScale = math.clamp(dist / 42, 0.6, 1.15);
	const emergePos = resolveGround(startGround.add(fwd.mul(4)).sub(right.mul(2)), startGround.Y);

	// Control points: emerge from ground near caster -> coil high over caster in an S -> dive to aim.
	const controlPoints: Array<Vector3> = [
		emergePos.add(new Vector3(0, -5, 0)),
		emergePos.add(new Vector3(0, 2, 0)),
		startGround.add(fwd.mul(2)).sub(right.mul(7.5 * arcScale)).add(new Vector3(0, 14 * arcScale, 0)),
		startGround.add(fwd.mul(dist * 0.24)).add(right.mul(9.5 * arcScale)).add(new Vector3(0, 23 * arcScale, 0)),
		startGround.add(fwd.mul(dist * 0.5)).sub(right.mul(8.5 * arcScale)).add(new Vector3(0, 29 * arcScale, 0)),
		startGround.add(fwd.mul(dist * 0.72)).add(right.mul(2.5 * arcScale)).add(new Vector3(0, 22 * arcScale, 0)),
		startGround.add(fwd.mul(dist * 0.9)).add(new Vector3(0, 9.5 * arcScale, 0)),
		impactPos.add(new Vector3(0, 0.5, 0)),
		impactPos.add(fwd.mul(4)).add(new Vector3(0, -7, 0)),
	];

	const arcTable = buildArcTable(controlPoints, SPLINE_SAMPLES);
	const apexPos = sampleArc(arcTable, arcTable.totalLength * 0.56);
	const divePos = sampleArc(arcTable, arcTable.totalLength * 0.72);
	const segSpacing = math.clamp(arcTable.totalLength * 0.022, 1.5, 2.35);

	let fistAura: LiveAura | undefined;
	let flightConn: RBXScriptConnection | undefined;
	const segments: Array<DragonSegment> = [];

	const stopFlight = (): void => {
		if (flightConn !== undefined) {
			flightConn.Disconnect();
			flightConn = undefined;
		}
		for (const seg of segments) {
			retireSegment(seg);
		}
		segments.clear();
	};

	const spawnDragonFlight = (): void => {
		const parkedCf = new CFrame(emergePos.add(new Vector3(0, -8, 0)));
		for (let i = 0; i < SEGMENT_COUNT; i += 1) {
			const radius = segmentRadius(i);
			const palette = i === 0 ? DRAGON_HEAD : DRAGON_BODY;
			const body = orb(radius, { palette });
			body.moveTo(parkedCf);

			const flame = aura("fire", body.part, {
				scale: math.max(0.55, radius * 0.65),
				palette: DRAGON_BODY,
			});
			flame.setIntensity(0);

			const extraInstances = i === 0 ? attachHeadTrail(body.part, radius) : [];
			segments.push({ body, flame, extraInstances, emerged: false, retired: false });
		}

		const startedAt = os.clock();
		flightConn = RunService.Heartbeat.Connect(() => {
			const elapsed = os.clock() - startedAt;
			const u = elapsed / FLIGHT_DURATION;
			const headDist = headProgress(u) * arcTable.totalLength;

			let aliveCount = 0;
			for (let i = 0; i < segments.size(); i += 1) {
				const seg = segments[i];
				if (seg.retired) {
					continue;
				}
				const segDist = headDist - i * segSpacing;
				if (segDist < 0) {
					aliveCount += 1;
					continue;
				}
				if (segDist > arcTable.totalLength) {
					retireSegment(seg);
					continue;
				}

				aliveCount += 1;
				const pos = sampleArc(arcTable, segDist);
				const lookPos = sampleArc(arcTable, math.min(arcTable.totalLength, segDist + 1.2));
				const dir = lookPos.sub(pos);
				const cf = dir.Magnitude > 1e-3 ? CFrame.lookAt(pos, lookPos) : new CFrame(pos);
				seg.body.moveTo(cf);

				if (!seg.emerged) {
					seg.emerged = true;
					const tailFactor = 1 - (i / SEGMENT_COUNT) * 0.35;
					seg.flame.setIntensity(tailFactor);
					for (const inst of seg.extraInstances) {
						if (inst.IsA("Trail")) {
							inst.Enabled = true;
						}
					}
				}
			}

			if (aliveCount === 0 || elapsed > FLIGHT_DURATION + 0.9) {
				stopFlight();
			}
		});
	};

	const getFistPos = (): Vector3 => {
		const rig = getCasterRig(caster);
		if (isLivePart(rig.rightHand)) {
			return rig.rightHand.Position;
		}
		return origin.Position.add(fwd.mul(2)).add(new Vector3(0, 1.2, 0));
	};

	timeline([
		// 0.00s: Punch wind-up — white-hot flash on fist.
		[
			0,
			() => {
				const fistPos = getFistPos();
				playSfxAt("charge", fistPos, { pitch: 1.15, volume: 0.75 });
				burst("flash", fistPos, { count: 6, scale: 1.6, palette: DRAGON_CORE });
				burst("sparks", fistPos, { count: 16, scale: 1.1, palette: DRAGON_CORE });
				lightPulse(fistPos, 18, 0.35, DRAGON_CORE);

				const rig = getCasterRig(caster);
				if (isLivePart(rig.rightHand)) {
					fistAura = aura("fire", rig.rightHand, { scale: 0.95, palette: DRAGON_BODY });
					fistAura.setIntensity(0.9);
				}
			},
		],

		// 0.30s: Fireball punch slam into the ground.
		[
			0.3,
			() => {
				if (fistAura !== undefined) {
					fistAura.stop();
					fistAura = undefined;
				}
				playSfxAt("fireWhoosh", emergePos, { pitch: 0.9, volume: 0.9 });
				burst("fire", emergePos.add(new Vector3(0, 1, 0)), {
					count: 20,
					scale: 1.8,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 70,
				});
				burst("flash", emergePos.add(new Vector3(0, 1, 0)), {
					count: 5,
					scale: 2.0,
					palette: DRAGON_CORE,
				});
				burst("smoke", emergePos.add(new Vector3(0, 0.5, 0)), {
					count: 10,
					scale: 1.6,
					palette: DRAGON_SMOKE,
				});
				debris(emergePos.add(new Vector3(0, 0.5, 0)), 6, { force: 26 });
				lightPulse(emergePos.add(new Vector3(0, 2, 0)), 28, 0.4, DRAGON_BODY);
				shake(0.3, 0.22, emergePos);
			},
		],

		// 0.45s: Fire dragon coils out of the ground and sweeps high in an S-curve.
		[
			FLIGHT_START,
			() => {
				playSfxAt("fireWhoosh", emergePos, { pitch: 0.75, volume: 1.0 });
				burst("fire", emergePos.add(new Vector3(0, 2, 0)), {
					count: 18,
					scale: 2.0,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 45,
				});
				debris(emergePos.add(new Vector3(0, 0.5, 0)), 8, { force: 34 });
				spawnDragonFlight();
			},
		],

		// 0.72s: Flame spikes flare around the emergence point as the dragon loops overhead.
		[
			0.72,
			() => {
				groundSpikes(emergePos, 8, 6, { duration: 0.9, palette: DRAGON_BODY });
			},
		],

		// 1.15s: High S-curve apex — scene darkens slightly before the dive.
		[
			1.15,
			() => {
				playSfxAt("fireWhoosh", apexPos, { pitch: 1.05, volume: 0.95 });
				screenTint("darken", 0.32, DRAGON_DARK);
				burst("embers", apexPos, { count: 16, scale: 1.6, palette: DRAGON_BODY });
			},
		],

		// 1.40s: Moment of the dive — speed lines, camera zoom, dragon breath flash.
		[
			1.4,
			() => {
				speedLines(0.45);
				fovPunch(-10, 0.35);
				playSfxAt("fireWhoosh", divePos, { pitch: 1.25, volume: 1.0 });
				burst("flash", divePos, { count: 5, scale: 2.2, palette: DRAGON_CORE });
				lightPulse(divePos, 36, 0.35, DRAGON_CORE);
			},
		],

		// 1.75s: Impact — huge fireball explosion, wide ring of fire wall, flame spikes, rocks & crater.
		[
			IMPACT_TIME,
			() => {
				playSfxAt("explosion", impactPos, { volume: 1.0, pitch: 0.88 });
				playSfxAt("fireWhoosh", impactPos, { volume: 0.9, pitch: 0.7 });

				screenTint("flash", 0.2, DRAGON_CORE);
				shake(1.0, 0.75, impactPos);
				fovPunch(14, 0.42);
				speedLines(0.35);
				lightPulse(impactPos.add(new Vector3(0, 5, 0)), 75, 0.9, DRAGON_CORE);

				dome(impactPos, 24, { duration: 1.0, palette: DRAGON_BODY });
				dome(impactPos, 15, { duration: 0.55, palette: DRAGON_HEAD });
				shockwave(impactPos.add(new Vector3(0, 0.3, 0)), 42, { duration: 0.7, palette: DRAGON_CORE });

				fireRing(impactPos, 30, { duration: 1.75, height: 11, palette: DRAGON_BODY });
				groundSpikes(impactPos, 25, 14, { duration: 1.45, palette: DRAGON_BODY });

				debris(impactPos.add(new Vector3(0, 1, 0)), 16, { force: 64 });
				crater(impactPos, 18, { stay: 6.0 });

				burst("flash", impactPos.add(new Vector3(0, 3, 0)), {
					count: 10,
					scale: 3.4,
					palette: DRAGON_CORE,
				});
				burst("fire", impactPos.add(new Vector3(0, 2.5, 0)), {
					count: 28,
					scale: 2.8,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 80,
				});
				burst("embers", impactPos.add(new Vector3(0, 4, 0)), {
					count: 24,
					scale: 2.0,
					palette: DRAGON_CORE,
					direction: new Vector3(0, 1, 0),
					spread: 85,
				});
			},
		],

		// 2.08s: Secondary inner flame spikes and outer ring smoke plumes.
		[
			2.08,
			() => {
				groundSpikes(impactPos, 20, 8, { duration: 1.15, palette: DRAGON_BODY });
				for (let i = 0; i < 6; i += 1) {
					const angle = (i / 6) * math.pi * 2;
					const rimProbe = impactPos.add(new Vector3(math.cos(angle) * 28, 4, math.sin(angle) * 28));
					const rimPos = resolveGround(rimProbe, impactPos.Y).add(new Vector3(0, 1.5, 0));
					burst("smoke", rimPos, {
						count: 6,
						scale: 2.4,
						palette: DRAGON_SMOKE,
						direction: new Vector3(0, 1, 0),
						spread: 50,
					});
					burst("dust", rimPos, {
						count: 6,
						scale: 1.8,
						palette: DRAGON_SMOKE,
						direction: new Vector3(math.cos(angle), 0.3, math.sin(angle)).Unit,
						spread: 50,
					});
				}
			},
		],

		// 2.70s: Long fade embers and lingering smoke over the scorched ring.
		[
			2.7,
			() => {
				burst("embers", impactPos.add(new Vector3(0, 3, 0)), {
					count: 16,
					scale: 1.4,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 70,
				});
				burst("smoke", impactPos.add(new Vector3(0, 2, 0)), {
					count: 10,
					scale: 2.0,
					palette: DRAGON_SMOKE,
				});
			},
		],

		// 3.50s: Final safety cleanup guarantee.
		[
			3.5,
			() => {
				if (fistAura !== undefined) {
					fistAura.stop();
					fistAura = undefined;
				}
				stopFlight();
			},
		],
	]);
}
