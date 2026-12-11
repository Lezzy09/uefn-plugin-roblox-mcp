import { Players, Workspace } from "@rbxts/services";
import {
	acquirePart,
	addStep,
	getVfxFolder,
	motionCount,
	motionDuration,
	registerEffect,
	releasePart,
	safeLookAt,
	detailAt,
} from "./pool";

const RAY_DEPTH = 200;
const FALLBACK_COLOR = Color3.fromRGB(82, 74, 70);
const CHARRED_TINT = Color3.fromRGB(28, 22, 22);

export interface GroundSample {
	position: Vector3;
	normal: Vector3;
	color: Color3;
	material: Enum.Material;
}

function buildExcludeList(): Array<Instance> {
	const exclude: Array<Instance> = [getVfxFolder()];
	for (const player of Players.GetPlayers()) {
		if (player.Character !== undefined) {
			exclude.push(player.Character);
		}
	}
	return exclude;
}

function isCharacterPart(instance: Instance): Model | undefined {
	let current = instance.Parent;
	while (current !== undefined && current !== Workspace) {
		if (current.IsA("Model") && current.FindFirstChildOfClass("Humanoid") !== undefined) {
			return current;
		}
		current = current.Parent;
	}
	return undefined;
}

/** Raycasts straight down ignoring VFX and characters (including NPC rigs). */
export function sampleGround(at: Vector3): GroundSample | undefined {
	const exclude = buildExcludeList();
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.IgnoreWater = true;

	const origin = at.add(new Vector3(0, 1.5, 0));
	const direction = new Vector3(0, -(RAY_DEPTH + 1.5), 0);

	for (let attempt = 0; attempt < 4; attempt += 1) {
		params.FilterDescendantsInstances = exclude;
		const result = Workspace.Raycast(origin, direction, params);
		if (result === undefined) {
			return undefined;
		}
		const rig = isCharacterPart(result.Instance);
		if (rig !== undefined) {
			exclude.push(rig);
			continue;
		}
		let color = FALLBACK_COLOR;
		let material: Enum.Material = Enum.Material.Slate;
		if (result.Instance === Workspace.Terrain) {
			const mat = result.Material;
			if (mat !== Enum.Material.Air && mat !== Enum.Material.Water) {
				material = mat;
				const [ok, terrainColor] = pcall(() => Workspace.Terrain.GetMaterialColor(mat));
				if (ok) {
					color = terrainColor;
				}
			}
		} else {
			color = result.Instance.Color;
			material = result.Instance.Material;
		}
		return {
			position: result.Position,
			normal: result.Normal,
			color,
			material,
		};
	}
	return undefined;
}

/** The ground point under a position (raycast down 200 studs), ignoring characters and VFX. */
export function groundBelow(at: Vector3): Vector3 | undefined {
	const sample = sampleGround(at);
	return sample !== undefined ? sample.position : undefined;
}

interface CraterRock {
	part: Part;
	restCFrame: CFrame;
	startY: number;
	endY: number;
}

/** Rocks in a ring around the point, coloured like the ground below, sinking away after `stay` seconds. */
export function crater(at: Vector3, radius: number, options?: { stay?: number }): void {
	const safeRadius = math.max(radius, 2);
	const sample = sampleGround(at);
	const center = sample !== undefined ? sample.position : at;
	const rockColor = (sample !== undefined ? sample.color : FALLBACK_COLOR).Lerp(CHARRED_TINT, 0.28);
	const rockMaterial = sample !== undefined ? sample.material : Enum.Material.Slate;

	const rockCount = motionCount(math.clamp(math.floor(safeRadius * 0.95), 8, 16), at);
	const staySec = motionDuration(options?.stay !== undefined ? math.max(options.stay, 0.3) : 3.5);
	const riseSec = 0.14;
	const sinkSec = 0.75;
	const totalSec = riseSec + staySec + sinkSec;

	const rocks: Array<CraterRock> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: rockCount }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const rock of rocks) {
			releasePart(rock.part);
		}
		rocks.clear();
	});

	const sizeScale = math.clamp(safeRadius / 10, 0.65, 1.9);
	for (let i = 0; i < rockCount; i += 1) {
		const angle = (i / rockCount) * math.pi * 2 + (math.random() - 0.5) * 0.35;
		const radial = safeRadius * (0.86 + math.random() * 0.24);
		const pos = new Vector3(center.X + math.cos(angle) * radial, center.Y, center.Z + math.sin(angle) * radial);

		const w = (1.5 + math.random() * 1.6) * sizeScale;
		const h = (1.0 + math.random() * 1.4) * sizeScale;
		const d = (1.4 + math.random() * 1.5) * sizeScale;

		// Face inward toward the blast center, then tilt outward like an upturned rim slab.
		const inward = safeLookAt(pos, center);
		const tilt = CFrame.Angles(math.rad(-(24 + math.random() * 26)), 0, math.rad((math.random() - 0.5) * 28));
		const restCFrame = inward.mul(tilt).add(new Vector3(0, h * 0.22, 0));

		const part = acquirePart(Enum.PartType.Block);
		part.Anchored = true;
		part.CanCollide = false;
		part.CanQuery = false;
		part.CanTouch = false;
		part.Material = rockMaterial;
		part.Color = rockColor;
		part.Size = new Vector3(w, h, d);
		part.Transparency = 0;

		const buryOffset = h * 1.15 + 0.8;
		part.CFrame = restCFrame.sub(new Vector3(0, buryOffset, 0));

		rocks.push({
			part,
			restCFrame,
			startY: buryOffset,
			endY: h * 1.35 + 1.0,
		});
	}

	let elapsed = 0;
	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		if (elapsed >= totalSec) {
			handle.release(false);
			return false;
		}
		if (elapsed < riseSec) {
			const u = elapsed / riseSec;
			const ease = 1 - (1 - u) * (1 - u) * (1 - u);
			for (const rock of rocks) {
				const offset = rock.startY * (1 - ease);
				rock.part.CFrame = rock.restCFrame.sub(new Vector3(0, offset, 0));
			}
		} else if (elapsed > riseSec + staySec) {
			const u = math.clamp((elapsed - riseSec - staySec) / sinkSec, 0, 1);
			const sinkEase = u * u;
			for (const rock of rocks) {
				rock.part.CFrame = rock.restCFrame.sub(new Vector3(0, rock.endY * sinkEase, 0));
				rock.part.Transparency = sinkEase;
			}
		} else {
			for (const rock of rocks) {
				rock.part.CFrame = rock.restCFrame;
			}
		}
		return true;
	});
}

interface DebrisChunk {
	part: Part;
	collisionArmed: boolean;
	sinking: boolean;
	sinkStartCFrame: CFrame;
	settleTime: number;
}

const DEBRIS_PHYS = new PhysicalProperties(0.05, 0.72, 0.34, 1, 1);

/** Rocks thrown up and out, falling with physics, then fading. */
export function debris(at: Vector3, count: number, options?: { force?: number }): void {
	if (detailAt(at) <= 0) {
		return;
	}
	const safeCount = motionCount(math.clamp(math.floor(count), 1, 14), at);
	const launchForce = options?.force !== undefined ? math.max(options.force, 8) : 44;

	const sample = sampleGround(at);
	const rockColor = (sample !== undefined ? sample.color : FALLBACK_COLOR).Lerp(CHARRED_TINT, 0.18);
	const rockMaterial = sample !== undefined ? sample.material : Enum.Material.Slate;

	const chunks: Array<DebrisChunk> = [];
	let stopStep: (() => void) | undefined;

	const handle = registerEffect({ parts: safeCount }, () => {
		if (stopStep !== undefined) {
			stopStep();
			stopStep = undefined;
		}
		for (const chunk of chunks) {
			releasePart(chunk.part);
		}
		chunks.clear();
	});

	for (let i = 0; i < safeCount; i += 1) {
		const angle = (i / safeCount) * math.pi * 2 + (math.random() - 0.5) * 0.5;
		const radial = 1.2 + math.random() * 2.2;
		const spawnPos = at.add(new Vector3(math.cos(angle) * radial, 1.0 + math.random() * 1.4, math.sin(angle) * radial));

		const s = 0.65 + math.random() * 1.25;
		const part = acquirePart(Enum.PartType.Block);
		part.Size = new Vector3(s * (0.8 + math.random() * 0.6), s * (0.65 + math.random() * 0.5), s * (0.8 + math.random() * 0.6));
		part.Material = rockMaterial;
		part.Color = rockColor;
		part.Transparency = 0;
		part.CanQuery = false;
		part.CanTouch = false;
		// Brief no-collide launch clears nearby characters before world bounce activates.
		part.CanCollide = false;
		part.Massless = true;
		part.CustomPhysicalProperties = DEBRIS_PHYS;
		part.CFrame = new CFrame(spawnPos).mul(
			CFrame.Angles(math.random() * math.pi * 2, math.random() * math.pi * 2, math.random() * math.pi * 2),
		);
		part.Anchored = false;

		const horizSpeed = launchForce * (0.38 + math.random() * 0.55);
		const upSpeed = launchForce * (0.55 + math.random() * 0.55);
		part.AssemblyLinearVelocity = new Vector3(math.cos(angle) * horizSpeed, upSpeed, math.sin(angle) * horizSpeed);
		part.AssemblyAngularVelocity = new Vector3(
			(math.random() * 2 - 1) * 14,
			(math.random() * 2 - 1) * 14,
			(math.random() * 2 - 1) * 14,
		);

		chunks.push({
			part,
			collisionArmed: false,
			sinking: false,
			sinkStartCFrame: part.CFrame,
			settleTime: motionDuration(1.55 + math.random() * 0.65),
		});
	}

	const sinkDuration = 0.65;
	let elapsed = 0;

	stopStep = addStep((dt) => {
		if (!handle.isAlive()) {
			return false;
		}
		elapsed += dt;
		let anyLeft = false;

		for (const chunk of chunks) {
			if (!chunk.collisionArmed && elapsed >= 0.14) {
				chunk.collisionArmed = true;
				chunk.part.CanCollide = true;
			}
			if (elapsed < chunk.settleTime) {
				anyLeft = true;
				continue;
			}
			if (!chunk.sinking) {
				chunk.sinking = true;
				chunk.part.Anchored = true;
				chunk.part.CanCollide = false;
				chunk.part.AssemblyLinearVelocity = Vector3.zero;
				chunk.part.AssemblyAngularVelocity = Vector3.zero;
				chunk.sinkStartCFrame = chunk.part.CFrame;
			}
			const u = math.clamp((elapsed - chunk.settleTime) / sinkDuration, 0, 1);
			if (u < 1) {
				anyLeft = true;
				const ease = u * u;
				chunk.part.CFrame = chunk.sinkStartCFrame.sub(new Vector3(0, 1.8 * ease, 0));
				chunk.part.Transparency = ease;
			} else {
				chunk.part.Transparency = 1;
			}
		}

		if (!anyLeft) {
			handle.release(false);
			return false;
		}
		return true;
	});
}
