import { RunService, Workspace } from "@rbxts/services";
import { playAttackAnimation } from "../anim";
import { CastHandle } from "./types";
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
	Palette,
	screenTint,
	shake,
	shockwave,
	speedLines,
	sprite,
	SpriteHandle,
	strip,
	StripHandle,
	timeline,
	scorch,
} from "../vfx";
import { DRAGON_CLIP } from "./poses";
import { getCasterRig, isLivePart, resolveGround, screenSource } from "./rig";

const DRAGON_CORE: Palette = ["#FFFFFF", "#FFF29C", "#FF9A1F"];
const DRAGON_BODY: Palette = ["#FFF08A", "#FF7B14", "#C8240E"];
const DRAGON_DARK: Palette = ["#1A0A08", "#2B100C"];
const DRAGON_SMOKE: Palette = ["#3A1E18", "#181014"];

const BODY_SEGMENTS = 22;
const SPLINE_SAMPLES = 96;
const FLIGHT_START = 0.45;
const IMPACT_TIME = 1.75;
const FLIGHT_DURATION = IMPACT_TIME - FLIGHT_START;

type LiveAura = Aura & { setIntensity(intensity: number): void };

interface BodySegment {
	bodyStrip?: StripHandle;
	jointFlame?: SpriteHandle;
	readonly hasJointFlame: boolean;
	readonly width: number;
	readonly scrollOffset: number;
	readonly startFrame: number;
	readonly flipFlame: boolean;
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
	return 1 + (u - 1) * 1.65;
}

/** Thick blazing body near the head, tapering smoothly to a fiery tail tip. */
function segmentWidth(index: number): number {
	const t = index / (BODY_SEGMENTS - 1);
	return 11 * (1 - 0.8 * t * t) * (1 - 0.14 * t);
}

function retireSegment(seg: BodySegment): void {
	if (seg.retired) {
		return;
	}
	seg.retired = true;
	if (seg.bodyStrip !== undefined) {
		seg.bodyStrip.destroy();
		seg.bodyStrip = undefined;
	}
	if (seg.jointFlame !== undefined) {
		seg.jointFlame.destroy();
		seg.jointFlame = undefined;
	}
}

/** `startAt`: seconds already elapsed when this client learns of the cast (0 for the caster's own). */
export function play(caster: Player, origin: CFrame, aim: Vector3, startAt = 0): CastHandle {
	const character = caster.Character;
	const anim = character !== undefined ? playAttackAnimation(character, "dragon", DRAGON_CLIP, startAt) : undefined;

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
	const segSpacing = math.clamp(arcTable.totalLength * 0.017, 1.25, 1.85);

	let fistAura: LiveAura | undefined;
	let flightConn: RBXScriptConnection | undefined;
	let headSprite: SpriteHandle | undefined;
	let headLightAtt: Attachment | undefined;
	const segments: Array<BodySegment> = [];

	const stopFlight = (): void => {
		if (flightConn !== undefined) {
			flightConn.Disconnect();
			flightConn = undefined;
		}
		if (headSprite !== undefined) {
			headSprite.destroy();
			headSprite = undefined;
		}
		if (headLightAtt !== undefined) {
			headLightAtt.Destroy();
			headLightAtt = undefined;
		}
		for (const seg of segments) {
			retireSegment(seg);
		}
		segments.clear();
	};

	const spawnDragonFlight = (): void => {
		headSprite = sprite("dragonHead", emergePos, {
			size: 16,
			life: math.huge,
			brightness: 2.6,
		});

		const lightAtt = new Instance("Attachment");
		lightAtt.Name = "DragonHeadLight";
		lightAtt.WorldPosition = emergePos;
		lightAtt.Parent = Workspace.Terrain;
		const headLight = new Instance("PointLight");
		headLight.Color = Color3.fromHex("#FF9A1F");
		headLight.Brightness = 4.2;
		headLight.Range = 36;
		headLight.Shadows = false;
		headLight.Parent = lightAtt;
		headLightAtt = lightAtt;

		for (let i = 0; i < BODY_SEGMENTS; i += 1) {
			segments.push({
				hasJointFlame: i % 2 === 0,
				width: segmentWidth(i),
				scrollOffset: (i * 0.31) % 1,
				startFrame: (i * 3) % 16,
				flipFlame: i % 4 === 0,
				retired: false,
			});
		}

		let headFlipped = false;
		const startedAt = os.clock();
		flightConn = RunService.RenderStepped.Connect(() => {
			const elapsed = os.clock() - startedAt;
			const u = elapsed / FLIGHT_DURATION;
			const headDist = headProgress(u) * arcTable.totalLength;

			// Update head sprite facing along the projected 2D screen travel direction.
			if (headSprite !== undefined) {
				if (headDist > arcTable.totalLength) {
					headSprite.destroy();
					headSprite = undefined;
					if (headLightAtt !== undefined) {
						headLightAtt.Destroy();
						headLightAtt = undefined;
					}
				} else {
					const headPos = sampleArc(arcTable, headDist);
					const aheadPos =
						headDist + 2.0 <= arcTable.totalLength
							? sampleArc(arcTable, headDist + 2.0)
							: headPos.add(headPos.sub(sampleArc(arcTable, math.max(0, headDist - 2.0))));

					headSprite.moveTo(headPos);
					if (headLightAtt !== undefined) {
						headLightAtt.WorldPosition = headPos;
					}
					if (u > 0.72) {
						const diveGrow = 12 + math.clamp((u - 0.72) / 0.28, 0, 1) * 1.8;
						headSprite.setSize(diveGrow);
					}

					const camera = Workspace.CurrentCamera;
					if (camera !== undefined) {
						const [p0] = camera.WorldToViewportPoint(headPos);
						const [p1] = camera.WorldToViewportPoint(aheadPos);
						if (p0.Z > 0.1 && p1.Z > 0.1) {
							const dx = p1.X - p0.X;
							const dy = p1.Y - p0.Y;
							if (dx * dx + dy * dy > 0.25) {
								if (math.abs(dx) > 1.2) {
									headFlipped = dx > 0;
								}
								// dragonHead faces left by default: flip when moving right on screen.
								const rotDeg = headFlipped ? math.deg(math.atan2(dy, dx)) : math.deg(math.atan2(-dy, -dx));
								headSprite.setFlip(headFlipped);
								headSprite.setRotation(rotDeg);
							}
						}
					}
				}
			}

			let aliveCount = headSprite !== undefined ? 1 : 0;
			for (let i = 0; i < segments.size(); i += 1) {
				const seg = segments[i];
				if (seg.retired) {
					continue;
				}
				const dFront = headDist - i * segSpacing;
				const dBack = dFront - segSpacing;
				if (dFront <= 0.2) {
					aliveCount += 1;
					continue;
				}
				if (dBack >= arcTable.totalLength) {
					retireSegment(seg);
					continue;
				}

				aliveCount += 1;
				const pFront = sampleArc(arcTable, math.clamp(dFront, 0, arcTable.totalLength));
				const pBack = sampleArc(arcTable, math.clamp(dBack, 0, arcTable.totalLength));
				const delta = pBack.sub(pFront);
				const len = delta.Magnitude;
				if (len < 0.05) {
					continue;
				}
				// Slight endpoint overlap hides seams on tight S-curve bends.
				const pad = delta.div(len).mul(0.45);
				const extFront = pFront.sub(pad);
				const extBack = pBack.add(pad);

				if (seg.bodyStrip === undefined) {
					seg.bodyStrip = strip("fireTrail", extFront, extBack, seg.width, {
						life: math.huge,
						scrollSpeed: 2.8,
						scrollOffset: seg.scrollOffset,
						brightness: 2.5,
					});
				} else {
					seg.bodyStrip.setEndpoints(extFront, extBack, seg.width);
				}

				if (seg.hasJointFlame) {
					const flameSize = seg.width * 1.05;
					if (seg.jointFlame === undefined) {
						seg.jointFlame = sprite("fire", pFront, {
							size: new Vector2(flameSize * 0.9, flameSize * 1.15),
							fps: 25,
							loop: true,
							startFrame: seg.startFrame,
							life: math.huge,
							brightness: 2.35,
							flip: seg.flipFlame,
						});
					} else {
						seg.jointFlame.moveTo(pFront);
					}
				}
			}

			if (aliveCount === 0 || elapsed > FLIGHT_DURATION + 0.95) {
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

	const steps = timeline([
		// 0.00s: Punch wind-up — white-hot impact flash on fist and fiery arm aura.
		[
			0,
			() => {
				const fistPos = getFistPos();
				playSfxAt("charge", fistPos, { pitch: 1.15, volume: 0.75 });
				burst("flash", fistPos, { count: 6, scale: 1.7, palette: DRAGON_CORE });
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
				sprite("explosion", emergePos.add(new Vector3(0, 3.2, 0)), {
					size: 13,
					frames: [1, 15],
					fps: 28,
					life: 0.52,
					grow: 1.15,
					fadeOut: 0.2,
					brightness: 2.6,
				});
				burst("fire", emergePos.add(new Vector3(0, 1, 0)), {
					count: 18,
					scale: 1.8,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 70,
				});
				burst("flash", emergePos.add(new Vector3(0, 1.5, 0)), {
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
				screenTint("darken", 0.32, DRAGON_DARK, screenSource(caster, origin.Position));
				burst("embers", apexPos, { count: 16, scale: 1.6, palette: DRAGON_BODY });
			},
		],

		// 1.40s: Moment of the dive — speed lines, camera zoom, dragon breath flash.
		[
			1.4,
			() => {
				speedLines(0.45, screenSource(caster, origin.Position));
				fovPunch(-10, 0.35, screenSource(caster, origin.Position));
				playSfxAt("fireWhoosh", divePos, { pitch: 1.25, volume: 1.0 });
				burst("flash", divePos, { count: 5, scale: 2.4, palette: DRAGON_CORE });
				lightPulse(divePos, 36, 0.35, DRAGON_CORE);
			},
		],

		// 1.75s: Impact — huge cel-shaded fireball explosion, wide ring of fire wall, flame spikes, rocks & crater.
		[
			IMPACT_TIME,
			() => {
				playSfxAt("explosion", impactPos, { volume: 1.0, pitch: 0.88 });
				playSfxAt("fireWhoosh", impactPos, { volume: 0.9, pitch: 0.7 });

				screenTint("flash", 0.2, DRAGON_CORE, screenSource(caster, impactPos));
				shake(1.0, 0.75, impactPos);
				fovPunch(14, 0.42, screenSource(caster, impactPos));
				speedLines(0.35, screenSource(caster, impactPos));
				lightPulse(impactPos.add(new Vector3(0, 5, 0)), 75, 0.9, DRAGON_CORE);

				dome(impactPos, 24, { duration: 1.0, palette: DRAGON_BODY });
				shockwave(impactPos.add(new Vector3(0, 0.3, 0)), 42, { duration: 0.7, palette: DRAGON_CORE });

				fireRing(impactPos, 30, { duration: 1.75, height: 11, palette: DRAGON_BODY });
				groundSpikes(impactPos, 25, 12, { duration: 1.45, palette: DRAGON_BODY });

				debris(impactPos.add(new Vector3(0, 1, 0)), 14, { force: 64 });
				crater(impactPos, 18, { stay: 6.0 });
				scorch("fire", impactPos, 17, { stay: 8 });

				burst("flash", impactPos.add(new Vector3(0, 3.5, 0)), {
					count: 8,
					scale: 3.6,
					palette: DRAGON_CORE,
				});
				burst("fire", impactPos.add(new Vector3(0, 2.5, 0)), {
					count: 24,
					scale: 2.8,
					palette: DRAGON_BODY,
					direction: new Vector3(0, 1, 0),
					spread: 80,
				});
				burst("embers", impactPos.add(new Vector3(0, 4, 0)), {
					count: 20,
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
				groundSpikes(impactPos, 20, 7, { duration: 1.15, palette: DRAGON_BODY });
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
					count: 14,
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
	], startAt);

	return {
		cancel: () => {
			steps.cancel();
			if (fistAura !== undefined) {
				fistAura.stop();
				fistAura = undefined;
			}
			stopFlight();
			anim?.stop(0.2);
		},
		freeze: (seconds) => anim?.freeze(seconds),
	};
}
