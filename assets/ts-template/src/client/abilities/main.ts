import { Players } from "@rbxts/services";
import { AbilityId } from "shared/abilities";
import { clientNet } from "shared/net";
import { preloadAttackAnimations } from "../anim";
import { preloadTextures } from "../vfx";
import * as dragon from "./dragon";
import { notifyAbilityUsed, startInput } from "./input";
import * as thunder from "./thunder";

let started = false;

function handleAbilityUsed(caster: Player, id: AbilityId, origin: CFrame, aim: Vector3): void {
	if (caster === Players.LocalPlayer) {
		notifyAbilityUsed(id);
	}
	if (id === "thunder") {
		thunder.play(caster, origin, aim);
	} else if (id === "dragon") {
		dragon.play(caster, origin, aim);
	}
}

export function start(): void {
	if (started) {
		return;
	}
	started = true;

	preloadTextures();
	preloadAttackAnimations();
	startInput();
	clientNet.on("abilityUsed", handleAbilityUsed);
}
