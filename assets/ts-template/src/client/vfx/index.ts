/**
 * VFX toolkit. CONTRACT: these signatures are final; bodies are implemented across sibling modules.
 * Every function is safe to call many times a second: work is pooled and capped (see BUDGET).
 * Everything created goes under Workspace.VFX (client only, never replicated) and cleans itself up.
 * When motion is reduced (isReducedMotion() from ../fx/motion), camera effects do nothing and
 * the rest is kept but shorter and calmer. Nothing here may error if a texture fails to load.
 */

export type {
	Aura,
	BoltOptions,
	Budget,
	BurstKind,
	BurstOptions,
	Palette,
	ShapeOptions,
	Timeline,
} from "./types";
export type { SpriteHandle, SpriteOptions, StripHandle, StripOptions } from "./sprites";
export type { Sheet, TextureName } from "./textures";

export { BUDGET } from "./pool";
export { timeline } from "./timeline";
export { aura, burst } from "./particles";
export { arcs, bolt } from "./bolts";
export { dome, fireRing, groundSpikes, orb, shockwave } from "./shapes";
export { crater, debris, groundBelow } from "./ground";
export { fovPunch, lightPulse, screenTint, shake, speedLines } from "./screen";
export { groundSprite, sprite, strip } from "./sprites";
export { scorch } from "./scorch";
export type { ScorchKind } from "./scorch";
export { preloadTextures, sheet } from "./textures";
