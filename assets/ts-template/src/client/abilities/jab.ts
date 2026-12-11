import { ComboId } from "shared/abilities";
import { Clip, playAttackAnimation } from "../anim";
import { playSfxAt } from "../fx/sfx";
import { burst, shockwave, timeline } from "../vfx";
import { JAB1_CLIP, JAB2_CLIP, JAB3_CLIP, JAB4_CLIP } from "./comboPoses";
import { CastHandle } from "./types";

const CLIPS: Record<ComboId, Clip> = { jab1: JAB1_CLIP, jab2: JAB2_CLIP, jab3: JAB3_CLIP, jab4: JAB4_CLIP };
const FINISHER_PALETTE = ["#FFFFFF", "#DDE6FF", "#8C96B4"];

function hitTime(clip: Clip): number {
	return clip.markers?.[0]?.at ?? 0.1;
}

/** One punch of the combo. The hit itself (impact, sound, push) comes from the server's `hit`. */
export function play(caster: Player, id: ComboId, origin: CFrame, startAt = 0): CastHandle {
	const character = caster.Character;
	const clip = CLIPS[id];
	const anim = character !== undefined ? playAttackAnimation(character, id, clip, startAt) : undefined;
	const at = hitTime(clip);
	const look = origin.LookVector;
	const forward = new Vector3(look.X, 0, look.Z).Magnitude > 0.05 ? new Vector3(look.X, 0, look.Z).Unit : new Vector3(0, 0, -1);
	const fist = origin.Position.add(forward.mul(3)).add(new Vector3(0, id === "jab4" ? 1.6 : 0.6, 0));
	const finisher = id === "jab4";

	const steps = timeline(
		[
			// The whoosh starts as the fist leaves, so it peaks on contact.
			[math.max(0, at - 0.07), () => playSfxAt("swing", fist, { pitch: finisher ? 0.82 : 1.05 + math.random() * 0.15 })],
			[
				at,
				() => {
					if (!finisher) {
						return;
					}
					shockwave(fist, 7, { duration: 0.26, palette: FINISHER_PALETTE });
					burst("dust", origin.Position.sub(new Vector3(0, 2.6, 0)), { count: 6, scale: 0.8 });
				},
			],
		],
		startAt,
	);

	return {
		cancel: () => {
			steps.cancel();
			anim?.stop(0.1);
		},
		freeze: (seconds) => anim?.freeze(seconds),
	};
}
