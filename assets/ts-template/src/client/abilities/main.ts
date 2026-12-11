import { Players } from "@rbxts/services";
import { AbilityId } from "shared/abilities";
import { clientNet } from "shared/net";
import { preloadAttackAnimations } from "../anim";
import { startGuard } from "../combat/guard";
import { startHits } from "../combat/hits";
import { preloadTextures } from "../vfx";
import { clearCooldown } from "./actions";
import { resetCombo } from "./combo";
import { onAbilityCancelled, onAbilityUsed } from "./casts";
import { startInput } from "./input";

let started = false;

export function start(): void {
	if (started) {
		return;
	}
	started = true;

	preloadTextures();
	preloadAttackAnimations();
	startInput();
	startHits();
	startGuard();
	clientNet.on("abilityUsed", onAbilityUsed);
	clientNet.on("abilityCancelled", (caster, castId, reason) => {
		const own: AbilityId | undefined = onAbilityCancelled(caster, castId);
		// Refused by the server: the attack never happened, so its cooldown does not run.
		if (own !== undefined && reason === "refused" && caster === Players.LocalPlayer) {
			clearCooldown(own);
			resetCombo();
		}
	});
}
