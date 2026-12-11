import { playAttackAnimation } from "../anim";
import { CastHandle } from "./types";
import { playSfxAt } from "../fx/sfx";
import {
	arcs,
	aura,
	Aura,
	bolt,
	burst,
	crater,
	debris,
	dome,
	fovPunch,
	lightPulse,
	Palette,
	screenTint,
	shake,
	shockwave,
	speedLines,
	sprite,
	strip,
	timeline,
	scorch,
} from "../vfx";
import { THUNDER_CLIP } from "./poses";
import { getCasterRig, isLivePart, resolveGround, screenSource } from "./rig";

const THUNDER_CORE: Palette = ["#FFFFFF", "#FFF4B8", "#FFB830", "#E85D1A"];
const THUNDER_HOT: Palette = ["#FFFFFF", "#FFF7C2", "#FFD257"];
const THUNDER_FLAME: Palette = ["#FFF2A6", "#FF9A1F", "#D93814"];
/** Dome: white-hot core, orange shell, red rim, as in the reference. */
const THUNDER_DOME: Palette = ["#FFF6D0", "#FF9A1F", "#D63A12"];
const THUNDER_DARK: Palette = ["#140C1C", "#2A1830"];
const THUNDER_SMOKE: Palette = ["#3A2622", "#1C1418"];

type LiveAura = Aura & { setIntensity(intensity: number): void };

function ringPoint(center: Vector3, radius: number, angle: number, yOffset: number): Vector3 {
	const probe = new Vector3(center.X + math.cos(angle) * radius, center.Y + 4, center.Z + math.sin(angle) * radius);
	const grounded = resolveGround(probe, center.Y);
	return grounded.add(new Vector3(0, yOffset, 0));
}

/** `startAt`: seconds already elapsed when this client learns of the cast (0 for the caster's own). */
export function play(caster: Player, origin: CFrame, aim: Vector3, startAt = 0): CastHandle {
	const character = caster.Character;
	const anim = character !== undefined ? playAttackAnimation(character, "thunder", THUNDER_CLIP, startAt) : undefined;

	const hitPos = resolveGround(aim, origin.Position.Y - 3);
	const skyPos = hitPos.add(new Vector3(0, 60, 0));
	const activeAuras: Array<LiveAura> = [];

	const currentBodyPos = (): Vector3 => {
		const rig = getCasterRig(caster);
		if (isLivePart(rig.torso)) {
			return rig.torso.Position;
		}
		if (isLivePart(rig.root)) {
			return rig.root.Position;
		}
		return hitPos.add(new Vector3(0, 4, 0));
	};

	const setAllAuraIntensity = (intensity: number): void => {
		for (const handle of activeAuras) {
			handle.setIntensity(intensity);
		}
	};

	const stopAllAuras = (): void => {
		for (const handle of activeAuras) {
			handle.stop();
		}
		activeAuras.clear();
	};

	const steps = timeline([
		// 0.00s: Anticipation — foot sparks, low bolts, fire sprites on arms, electric sprites on body.
		[
			0,
			() => {
				playSfxAt("charge", origin.Position);

				const feetPos = hitPos.add(new Vector3(0, 0.4, 0));
				burst("sparks", feetPos, {
					count: 16,
					scale: 1.1,
					palette: THUNDER_CORE,
					direction: new Vector3(0, 1, 0),
					spread: 75,
				});
				burst("electric", feetPos, { count: 10, scale: 1.0, palette: THUNDER_CORE });

				// Low bolts crawling across the ground around the caster's feet.
				for (let i = 0; i < 3; i += 1) {
					const angle = (i / 3) * math.pi * 2 + 0.4;
					const outer = ringPoint(hitPos, 5.5, angle, 0.35);
					bolt(feetPos, outer, {
						width: 0.28,
						jitter: 0.7,
						branches: 1,
						duration: 0.32,
						palette: THUNDER_CORE,
					});
				}

				const rig = getCasterRig(caster);
				if (isLivePart(rig.leftArm)) {
					const leftFire = aura("fire", rig.leftArm, { scale: 0.85, palette: THUNDER_FLAME });
					leftFire.setIntensity(0.6);
					activeAuras.push(leftFire);
					arcs(rig.leftArm, 0.82, { width: 0.16, jitter: 0.55, palette: THUNDER_CORE });
				}
				if (isLivePart(rig.rightArm)) {
					const rightFire = aura("fire", rig.rightArm, { scale: 0.85, palette: THUNDER_FLAME });
					rightFire.setIntensity(0.6);
					activeAuras.push(rightFire);
					arcs(rig.rightArm, 0.82, { width: 0.16, jitter: 0.55, palette: THUNDER_CORE });
				}
				if (isLivePart(rig.torso)) {
					const bodyElec = aura("electric", rig.torso, { scale: 1.15, palette: THUNDER_CORE });
					bodyElec.setIntensity(0.65);
					activeAuras.push(bodyElec);
					arcs(rig.torso, 0.85, { width: 0.2, jitter: 0.8, palette: THUNDER_CORE });
				}
			},
		],

		// 0.26s: Charge rises — brighter arm/body flames and crackling outward arcs.
		[
			0.26,
			() => {
				setAllAuraIntensity(0.95);
				const bodyPos = currentBodyPos();
				const floatPeak = hitPos.add(new Vector3(0, 5.5, 0));

				burst("fire", bodyPos, {
					count: 14,
					scale: 1.35,
					palette: THUNDER_FLAME,
					direction: new Vector3(0, 1, 0),
					spread: 45,
				});
				burst("electric", bodyPos, {
					count: 10,
					scale: 1.25,
					palette: THUNDER_CORE,
				});
				burst("sparks", hitPos.add(new Vector3(0, 1.5, 0)), {
					count: 14,
					scale: 1.25,
					palette: THUNDER_CORE,
					direction: new Vector3(0, 1, 0),
					spread: 40,
				});
				lightPulse(bodyPos, 24, 0.45, THUNDER_CORE);

				bolt(hitPos.add(new Vector3(0, 0.2, 0)), floatPeak, {
					width: 0.34,
					jitter: 0.6,
					branches: 1,
					duration: 0.35,
					palette: THUNDER_FLAME,
				});

				for (let i = 0; i < 3; i += 1) {
					const angle = (i / 3) * math.pi * 2 + 1.1;
					const groundEnd = ringPoint(hitPos, 11, angle, 0.4);
					bolt(bodyPos, groundEnd, {
						width: 0.32,
						jitter: 1.4,
						branches: 1,
						duration: 0.26,
						palette: THUNDER_CORE,
					});
				}
			},
		],

		// 0.50s: Scene darkens + brief tense beat before the sky strike.
		[
			0.5,
			() => {
				const bodyPos = currentBodyPos();
				screenTint("darken", 0.36, THUNDER_DARK, screenSource(caster, bodyPos));
				fovPunch(-6, 0.34, screenSource(caster, bodyPos));
				shake(0.22, 0.3, bodyPos);

				burst("flash", skyPos, { count: 4, scale: 2.2, palette: THUNDER_HOT });
				bolt(skyPos, hitPos.add(new Vector3(0, 16, 0)), {
					width: 0.6,
					jitter: 2.2,
					branches: 2,
					duration: 0.22,
					palette: THUNDER_CORE,
				});
				burst("smoke", hitPos.add(new Vector3(0, 10, 0)), {
					count: 8,
					scale: 2.4,
					palette: THUNDER_SMOKE,
				});
			},
		],

		// 0.85s: Violent impact — big drawn bolt strip from the sky, impact flash, explosion dome & ring.
		[
			0.85,
			() => {
				playSfxAt("thunderHit", hitPos);
				playSfxAt("explosion", hitPos, { volume: 0.9, pitch: 0.92 });

				bolt(skyPos, hitPos, {
					width: 2.4,
					jitter: 2.8,
					branches: 3,
					duration: 0.5,
					palette: THUNDER_CORE,
				});
				// Bold hero drawn bolt strip straight down the strike axis.
				strip("bolt", skyPos, hitPos, 11.5, {
					life: 0.34,
					fadeOut: 0.48,
					tint: Color3.fromHex("#FFF6C8"),
					brightness: 3.6,
					flip: math.random() < 0.5,
				});
				sprite("impact", hitPos.add(new Vector3(0, 3.5, 0)), {
					size: 22,
					grow: 1.6,
					life: 0.22,
					rotation: math.random() * 360,
					spin: 110,
					fadeOut: 0.65,
					tint: Color3.fromHex("#FFF7C2"),
					brightness: 3.5,
				});

				screenTint("flash", 0.18, THUNDER_HOT, screenSource(caster, hitPos));
				shake(0.95, 0.65, hitPos);
				fovPunch(12, 0.38, screenSource(caster, hitPos));
				speedLines(0.32, screenSource(caster, hitPos));
				lightPulse(hitPos.add(new Vector3(0, 4, 0)), 65, 0.7, THUNDER_CORE);

				dome(hitPos, 23, { duration: 1.05, palette: THUNDER_DOME });
				shockwave(hitPos.add(new Vector3(0, 0.25, 0)), 34, { duration: 0.65, palette: THUNDER_CORE });

				burst("flash", hitPos.add(new Vector3(0, 2.5, 0)), {
					count: 6,
					scale: 3.0,
					palette: THUNDER_HOT,
				});
				burst("fire", hitPos.add(new Vector3(0, 2, 0)), {
					count: 20,
					scale: 2.4,
					palette: THUNDER_FLAME,
					direction: new Vector3(0, 1, 0),
					spread: 85,
				});
				burst("sparks", hitPos.add(new Vector3(0, 2.5, 0)), {
					count: 18,
					scale: 1.9,
					palette: THUNDER_CORE,
				});

				debris(hitPos.add(new Vector3(0, 1, 0)), 14, { force: 58 });
				crater(hitPos, 15, { stay: 5.5 });
				scorch("bolt", hitPos, 13, { stay: 7 });
			},
		],

		// 0.96s: Branching ground bolts and wide cel-shaded dust/dark-smoke ring.
		[
			0.96,
			() => {
				const startPos = hitPos.add(new Vector3(0, 0.6, 0));
				for (let i = 0; i < 5; i += 1) {
					const angle = (i / 5) * math.pi * 2 + 0.25;
					const tip = ringPoint(hitPos, 16 + (i % 2) * 5, angle, 0.5);
					bolt(startPos, tip, {
						width: 0.45,
						jitter: 1.8,
						branches: 1,
						duration: 0.38,
						palette: THUNDER_CORE,
					});
				}

				for (let i = 0; i < 6; i += 1) {
					const angle = (i / 6) * math.pi * 2;
					const smokePos = ringPoint(hitPos, 14, angle, 0.8);
					burst("dust", smokePos, {
						count: 8,
						scale: 2.0,
						palette: THUNDER_SMOKE,
						direction: new Vector3(math.cos(angle), 0.35, math.sin(angle)).Unit,
						spread: 55,
					});
					burst("smoke", smokePos, {
						count: 6,
						scale: 2.2,
						palette: THUNDER_SMOKE,
						direction: new Vector3(0, 1, 0),
						spread: 60,
					});
				}
			},
		],

		// 1.18s: Secondary ground crackle and billowing outer dark smoke ring.
		[
			1.18,
			() => {
				setAllAuraIntensity(0.45);
				burst("embers", hitPos.add(new Vector3(0, 4, 0)), {
					count: 16,
					scale: 1.7,
					palette: THUNDER_FLAME,
					direction: new Vector3(0, 1, 0),
					spread: 80,
				});

				for (let i = 0; i < 3; i += 1) {
					const angle = (i / 3) * math.pi * 2 + 0.7;
					const fromPos = ringPoint(hitPos, 7, angle, 0.5);
					const toPos = ringPoint(hitPos, 15, angle + 0.35, 0.4);
					bolt(fromPos, toPos, {
						width: 0.32,
						jitter: 1.1,
						branches: 1,
						duration: 0.26,
						palette: THUNDER_CORE,
					});
				}

				for (let i = 0; i < 6; i += 1) {
					const angle = (i / 6) * math.pi * 2 + 0.52;
					const outerSmoke = ringPoint(hitPos, 18, angle, 1.0);
					burst("smoke", outerSmoke, {
						count: 6,
						scale: 2.4,
						palette: THUNDER_SMOKE,
						direction: new Vector3(0, 1, 0),
						spread: 50,
					});
				}
			},
		],

		// 1.58s: Residual sky flicker down into the smoking crater (final frame accent).
		[
			1.58,
			() => {
				setAllAuraIntensity(0.2);
				bolt(skyPos, hitPos, {
					width: 0.65,
					jitter: 1.4,
					branches: 1,
					duration: 0.22,
					palette: THUNDER_CORE,
				});
				burst("sparks", hitPos.add(new Vector3(0, 1, 0)), {
					count: 10,
					scale: 1.2,
					palette: THUNDER_CORE,
				});
				lightPulse(hitPos.add(new Vector3(0, 2, 0)), 26, 0.25, THUNDER_CORE);
			},
		],

		// 2.18s: Clean finish — stop every aura and drift final embers.
		[
			2.18,
			() => {
				stopAllAuras();
				burst("embers", hitPos.add(new Vector3(0, 2, 0)), {
					count: 8,
					scale: 1.0,
					palette: THUNDER_FLAME,
				});
			},
		],
	], startAt);

	return {
		cancel: () => {
			steps.cancel();
			stopAllAuras();
			anim?.stop(0.2);
		},
		freeze: (seconds) => anim?.freeze(seconds),
	};
}
