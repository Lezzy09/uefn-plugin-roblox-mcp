import { toMotorTransform } from "./math";
import { resolveRig } from "./rig";
import { bakeClip, sampleJoint } from "./sample";
import { Clip } from "./types";

/**
 * Turns a code clip into a real KeyframeSequence for `rig` (an R6 or R15 model), sampled from the same
 * maths as the live player so the published animation moves identically. Run it in Studio (edit mode),
 * then publish the result with the roblox_animation_publish tool:
 *   require(game.StarterPlayer.StarterPlayerScripts.TS.anim.export).toKeyframeSequence(clip, rig)
 * The clip's markers become KeyframeMarkers, plus "End" where the fade out starts.
 */
export function toKeyframeSequence(clip: Clip, rig: Model, fps = 60): KeyframeSequence {
	const resolved = resolveRig(rig);
	if (resolved.joints.size() === 0) {
		error(`${rig.GetFullName()} has no R6 or R15 joints`);
	}
	const baked = bakeClip(clip, !resolved.isR15);
	// Hold the last pose through the fade: the player stops the track on "End" with blendOut.
	const length = baked.fadeStart + baked.blendOut;
	const frames = math.max(1, math.ceil(length * fps));

	const sequence = new Instance("KeyframeSequence");
	sequence.Name = rig.Name;
	sequence.Loop = false;
	sequence.Priority = Enum.AnimationPriority.Action;

	const markerFrames = new Map<number, Array<string>>();
	const addMarker = (name: string, at: number) => {
		const frame = math.clamp(math.round(at * fps), 0, frames);
		const names = markerFrames.get(frame) ?? [];
		names.push(name);
		markerFrames.set(frame, names);
	};
	for (const marker of clip.markers ?? []) {
		addMarker(marker.name, marker.at);
	}
	addMarker("End", baked.fadeStart);

	for (let frame = 0; frame <= frames; frame += 1) {
		const t = frame / fps;
		const keyframe = new Instance("Keyframe");
		keyframe.Time = t;

		// Poses nest like the joints: HumanoidRootPart > LowerTorso > UpperTorso > ...
		const poses = new Map<string, Pose>();
		const poseFor = (name: string): Pose => {
			let pose = poses.get(name);
			if (pose === undefined) {
				pose = new Instance("Pose");
				pose.Name = name;
				pose.EasingStyle = Enum.PoseEasingStyle.Linear;
				pose.Weight = 1;
				poses.set(name, pose);
			}
			return pose;
		};
		for (const joint of resolved.joints) {
			if (joint.part0 === "" || joint.part1 === "") {
				continue;
			}
			const sample = sampleJoint(baked, joint.name, t);
			const child = poseFor(joint.part1);
			child.CFrame = toMotorTransform(
				joint.c0Rot,
				joint.c0RotInv,
				sample.rot,
				joint.name === "root" ? sample.pos : undefined,
			);
			child.Parent = poseFor(joint.part0);
		}
		poses.forEach((pose) => {
			if (pose.Parent === undefined) {
				pose.Parent = keyframe;
			}
		});

		for (const name of markerFrames.get(frame) ?? []) {
			const marker = new Instance("KeyframeMarker");
			marker.Name = name;
			marker.Parent = keyframe;
		}
		keyframe.Parent = sequence;
	}
	return sequence;
}
