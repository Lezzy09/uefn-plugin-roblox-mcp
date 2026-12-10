import { groundBelow } from "../vfx";

export interface CasterRig {
	readonly root?: BasePart;
	readonly torso?: BasePart;
	readonly leftArm?: BasePart;
	readonly rightArm?: BasePart;
	readonly rightHand?: BasePart;
}

function findPart(character: Model, names: ReadonlyArray<string>): BasePart | undefined {
	for (const name of names) {
		const child = character.FindFirstChild(name);
		if (child !== undefined && child.IsA("BasePart")) {
			return child;
		}
	}
	return undefined;
}

/** Resolves key body parts on both R6 and R15 characters. */
export function getCasterRig(caster: Player): CasterRig {
	const character = caster.Character;
	if (character === undefined) {
		return {};
	}
	const root = findPart(character, ["HumanoidRootPart"]);
	const torso = findPart(character, ["UpperTorso", "Torso"]) ?? root;
	const leftArm = findPart(character, ["LeftUpperArm", "Left Arm"]);
	const rightArm = findPart(character, ["RightUpperArm", "Right Arm"]);
	const rightHand = findPart(character, ["RightHand", "RightLowerArm", "Right Arm"]) ?? rightArm ?? root;
	return { root, torso, leftArm, rightArm, rightHand };
}

export function isLivePart(part: BasePart | undefined): part is BasePart {
	return part !== undefined && part.Parent !== undefined;
}

export function resolveGround(at: Vector3, fallbackY: number): Vector3 {
	const hit = groundBelow(at);
	if (hit !== undefined) {
		return hit;
	}
	return new Vector3(at.X, fallbackY, at.Z);
}
