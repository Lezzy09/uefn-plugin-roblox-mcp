/**
 * Published animation ids per attack and rig ("rbxassetid://123"). Empty = the game animates in code
 * (client/abilities/poses.ts), which always works. Filled by exporting the clip in Studio and publishing it
 * with roblox_animation_publish; the game owner (user or group) must own them or Roblox will not play them.
 */
export const ANIMATIONS = {
	thunder: { r6: "", r15: "" },
	dragon: { r6: "", r15: "" },
	jab1: { r6: "", r15: "" },
	jab2: { r6: "", r15: "" },
	jab3: { r6: "", r15: "" },
	jab4: { r6: "", r15: "" },
};

export type AnimationName = keyof typeof ANIMATIONS;
