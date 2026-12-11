/**
 * Character animation for R6 and R15: poses keyed in code (play), exported to a real KeyframeSequence
 * (export.ts) and, once published, played by the Animator (playAttackAnimation).
 */

export type { Clip, ClipHandle, ClipMarker, EaseName, JointName, JointPose, KeyFrame, Pose, RootPose } from "./types";
export { play } from "./player";
export type { AttackAnimation } from "./library";
export { playAttackAnimation, preloadAttackAnimations } from "./library";
