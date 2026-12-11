import { ContentProvider, Players } from "@rbxts/services";
import { ANIMATIONS, AnimationName } from "shared/animations";
import { freezeClip, play } from "./player";
import { Clip } from "./types";

/**
 * Plays an attack animation: the published one through the Animator when its id is set and loads, else the
 * code clip. A track the owner starts on its own character replicates to everyone, so with an id only the
 * caster's client plays it; without one, every client animates the caster in code like the effects.
 */

export interface AttackAnimation {
	readonly stop: (fadeOut?: number) => void;
	/** Hit-stop: hold the pose this long. */
	readonly freeze: (seconds: number) => void;
}

const NONE: AttackAnimation = { stop: () => {}, freeze: () => {} };
/** Ids Roblox refused here (wrong owner, deleted, moderated): use the code clip for the rest of the session. */
const refused = new Set<string>();
const tracks = new Map<Animator, Map<string, AnimationTrack>>();

function animationId(character: Model, name: AnimationName): string {
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		return "";
	}
	const ids = ANIMATIONS[name];
	const id = humanoid.RigType === Enum.HumanoidRigType.R15 ? ids.r15 : ids.r6;
	return refused.has(id) ? "" : id;
}

function loadTrack(character: Model, id: string): AnimationTrack | undefined {
	const animator = character.FindFirstChildOfClass("Humanoid")?.FindFirstChildOfClass("Animator");
	if (animator === undefined) {
		return undefined;
	}
	let cache = tracks.get(animator);
	if (cache === undefined) {
		const fresh = new Map<string, AnimationTrack>();
		cache = fresh;
		tracks.set(animator, fresh);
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

function codeAnimation(character: Model, clip: Clip, startAt: number): AttackAnimation {
	const handle = play(character, clip, startAt);
	return {
		stop: (fadeOut) => handle.stop(fadeOut),
		freeze: (seconds) => freezeClip(character, seconds),
	};
}

export function playAttackAnimation(character: Model, name: AnimationName, clip: Clip, startAt = 0): AttackAnimation {
	const id = animationId(character, name);
	if (id === "") {
		return codeAnimation(character, clip, startAt);
	}
	const owner = Players.GetPlayerFromCharacter(character);
	if (owner !== undefined && owner !== Players.LocalPlayer) {
		return NONE;
	}
	const track = loadTrack(character, id);
	if (track === undefined) {
		return codeAnimation(character, clip, startAt);
	}
	track.Play(math.max(0.05, clip.blendIn));
	if (startAt > 0) {
		track.TimePosition = startAt;
	}
	// A refused animation never gets a length: switch to the code clip while it is still early.
	if (track.Length <= 0) {
		const code = codeAnimation(character, clip, startAt);
		const probe = task.delay(0.25, () => {
			if (track.Length <= 0) {
				refused.add(id);
				track.Stop(0);
			} else {
				code.stop(0.1);
			}
		});
		return {
			stop: (fadeOut) => {
				task.cancel(probe);
				code.stop(fadeOut);
				track.Stop(fadeOut ?? 0.1);
			},
			freeze: (seconds) => code.freeze(seconds),
		};
	}
	const ended = track.GetMarkerReachedSignal("End").Connect(() => {
		ended.Disconnect();
		track.Stop(clip.blendOut);
	});
	track.Stopped.Once(() => ended.Disconnect());
	return {
		stop: (fadeOut) => track.Stop(fadeOut ?? 0.1),
		freeze: (seconds) => {
			track.AdjustSpeed(0);
			task.delay(seconds, () => track.AdjustSpeed(1));
		},
	};
}

/** Downloads the published attack animations ahead of time, so the first cast is not late. */
export function preloadAttackAnimations(): void {
	const animations: Array<Instance> = [];
	for (const [, rigs] of pairs(ANIMATIONS)) {
		for (const [, id] of pairs(rigs)) {
			if (id !== "") {
				const animation = new Instance("Animation");
				animation.AnimationId = id;
				animations.push(animation);
			}
		}
	}
	if (animations.size() > 0) {
		task.spawn(() =>
			pcall(() =>
				ContentProvider.PreloadAsync(animations, (contentId, status) => {
					// Roblox refuses animations the game owner does not own: fall back to code for those.
					if (status === Enum.AssetFetchStatus.Failure) {
						refused.add(contentId);
					}
				}),
			),
		);
	}
}
