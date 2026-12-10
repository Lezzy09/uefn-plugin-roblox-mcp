/**
 * Procedural R6/R15 character animation engine.
 * Blends keyed character-frame poses over Roblox's Animator in RunService.Stepped.
 */

export type { Clip, ClipHandle, EaseName, JointName, JointPose, KeyFrame, Pose, RootPose } from "./types";
export { play } from "./player";
