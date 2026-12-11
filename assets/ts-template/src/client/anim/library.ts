import { ContentProvider, Players } from "@rbxts/services";
import { ANIMATIONS, AnimationName } from "shared/animations";
import { play } from "./player";
import { Clip } from "./types";

/**
 * Plays an attack animation: the published one through the Animator when its id is set, else the code clip.
 * A track the owner starts on its own character replicates to everyone, so with an id only the caster's
 * client plays it; without one, every client animates the caster in code like the effects.
 */

const tracks = new Map<Animator, Map<string, AnimationTrack>>();

function animationId(character: Model, name: AnimationName): string {
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		return "";
	}
	const ids = ANIMATIONS[name];
	return humanoid.RigType === Enum.HumanoidRigType.R15 ? ids.r15 : ids.r6;
}

function loadTrack(character: Model, id: string): AnimationTrack | undefined {
	const animator = character.FindFirstChildOfClass("Humanoid")?.FindFirstChildOfClass("Animator");
	if (animator === undefined) {
		return undefined;
	}
	let cache = tracks.get(animator);
	if (cache === undefined) {
		cache = new Map();
		tracks.set(animator, cache);
		animator.Destroying.Connect(() => tracks.delete(animator));
	}
	const cached = cache.get(id);
	if (cached !== undefined) {
		return cached;
	}
	const animation = new Instance("Animation");
	animation.AnimationId = id;
	const [ok, track] = pcall(() => animator.LoadAnimation(animation));
	if (!ok || !typeIs(track, "Instance")) {
		return undefined;
	}
	track.Priority = Enum.AnimationPriority.Action;
	cache.set(id, track);
	return track;
}

export function playAttackAnimation(character: Model, name: AnimationName, clip: Clip): void {
	const id = animationId(character, name);
	if (id === "") {
		play(character, clip);
		return;
	}
	const owner = Players.GetPlayerFromCharacter(character);
	if (owner !== undefined && owner !== Players.LocalPlayer) {
		return;
	}
	const track = loadTrack(character, id);
	if (track === undefined) {
		play(character, clip);
		return;
	}
	track.Play(math.max(0.05, clip.blendIn));
	const ended = track.GetMarkerReachedSignal("End").Connect(() => {
		ended.Disconnect();
		track.Stop(clip.blendOut);
	});
	track.Stopped.Once(() => ended.Disconnect());
}

/** Downloads the local player's published attack animations ahead of time, so the first cast is not late. */
export function preloadAttackAnimations(): void {
	const ids: Array<Instance> = [];
	for (const [, rigs] of pairs(ANIMATIONS)) {
		for (const [, id] of pairs(rigs)) {
			if (id !== "") {
				const animation = new Instance("Animation");
				animation.AnimationId = id;
				ids.push(animation);
			}
		}
	}
	if (ids.size() > 0) {
		task.spawn(() => pcall(() => ContentProvider.PreloadAsync(ids)));
	}
}
