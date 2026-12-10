import { Workspace } from "@rbxts/services";
import { groundBelow } from "./ground";
import { addStep, EffectHandle, getVfxAnchor, getVfxFolder, registerEffect } from "./pool";
import { sheet, Sheet, TextureName } from "./textures";

export interface SpriteOptions {
	/** Size in studs: number (square) or Vector2(width, height). Default 4. */
	size?: number | Vector2;
	/** Flipbook speed in frames per second. Default 24. */
	fps?: number;
	/** Loop flipbook frames until life expires. Default false. */
	loop?: boolean;
	/** Inclusive [first, last] frame indices. */
	frames?: readonly [number, number];
	/** Pick one random frame and hold it without flipbook playback. */
	randomFrame?: boolean;
	/** Starting frame index inside the frame range (useful for out-of-phase loops). */
	startFrame?: number;
	/** If > 0, jump to a random frame and random rotation every N seconds (electric crackle). */
	flickerInterval?: number;
	/** Lifetime in seconds; default = frame count / fps (0.35 for single-frame sheets). */
	life?: number;
	/** Initial rotation in degrees. */
	rotation?: number;
	/** Angular speed in degrees per second. */
	spin?: number;
	/** World velocity in studs/s. */
	velocity?: Vector3;
	/** Exponential velocity drag per second. */
	drag?: number;
	/** Downward acceleration in studs/s^2 (negative rises upward). */
	gravity?: number;
	/** End-of-life size multiplier (1 = constant). */
	grow?: number;
	/** Fraction of life (0..1) spent fading in. */
	fadeIn?: number;
	/** Fraction of life (0..1) spent fading out. */
	fadeOut?: number;
	/** Base transparency (0 = opaque, 1 = invisible). */
	transparency?: number;
	/** ImageColor3 tint. Default white. */
	tint?: Color3;
	/** Gui Brightness when LightInfluence is low. Default 2. */
	brightness?: number;
	/** Gui LightInfluence (0 = self-lit glow, 1 = scene lit). Default 0. */
	lightInfluence?: number;
	/** Mirror horizontally. Default false. */
	flip?: boolean;
}

export interface StripOptions extends SpriteOptions {
	/** Horizontal texture scroll speed in widths per second. */
	scrollSpeed?: number;
	/** Initial scroll phase (0..1). */
	scrollOffset?: number;
}

export interface SpriteHandle {
	moveTo(pos: Vector3): void;
	setRotation(deg: number): void;
	setSize(size: number | Vector2): void;
	setFlip(flip: boolean): void;
	setFrame(frame: number): void;
	setTransparency(transparency: number): void;
	destroy(): void;
	isAlive(): boolean;
}

export interface StripHandle extends SpriteHandle {
	setEndpoints(from: Vector3, to: Vector3, width?: number): void;
}

interface BillboardSlot {
	gui: BillboardGui;
	label: ImageLabel;
}

interface SurfaceSlot {
	part: Part;
	gui: SurfaceGui;
	label: ImageLabel;
	label2: ImageLabel;
}

type SpriteKind = "billboard" | "ground" | "strip";

interface ActiveSprite {
	kind: SpriteKind;
	alive: boolean;
	handle: EffectHandle;
	sheet: Sheet;
	billboard?: BillboardSlot;
	surface?: SurfaceSlot;
	pos: Vector3;
	fromPos: Vector3;
	toPos: Vector3;
	baseSize: Vector2;
	stripWidth: number;
	grow: number;
	rotation: number;
	spin: number;
	velocity: Vector3;
	drag: number;
	gravity: number;
	life: number;
	elapsed: number;
	fps: number;
	loop: boolean;
	firstFrame: number;
	frameCount: number;
	frameOffset: number;
	animated: boolean;
	flickerInterval: number;
	flickerAccum: number;
	currentFrame: number;
	flip: boolean;
	fadeIn: number;
	fadeOut: number;
	baseTransparency: number;
	scrollSpeed: number;
	scrollOffset: number;
}

const CANVAS_PX = 256;
const PARKED_POS = new Vector3(0, -10000, 0);
const PARKED_CF = new CFrame(PARKED_POS);
const WHITE = Color3.fromRGB(255, 255, 255);
const MAX_POOL_BILLBOARDS = 140;
const MAX_POOL_SURFACES = 96;

const billboardPool: Array<BillboardSlot> = [];
const surfacePool: Array<SurfaceSlot> = [];
const activeList: Array<ActiveSprite> = [];
let stepperStop: (() => void) | undefined;

const DEAD_HANDLE: SpriteHandle = {
	moveTo(): void {},
	setRotation(): void {},
	setSize(): void {},
	setFlip(): void {},
	setFrame(): void {},
	setTransparency(): void {},
	destroy(): void {},
	isAlive(): boolean {
		return false;
	},
};

const DEAD_STRIP_HANDLE: StripHandle = {
	moveTo(): void {},
	setRotation(): void {},
	setSize(): void {},
	setFlip(): void {},
	setFrame(): void {},
	setTransparency(): void {},
	setEndpoints(): void {},
	destroy(): void {},
	isAlive(): boolean {
		return false;
	},
};

function toSizeVector(size: number | Vector2 | undefined, fallback: number): Vector2 {
	if (size === undefined) {
		return new Vector2(fallback, fallback);
	}
	if (typeIs(size, "Vector2")) {
		return new Vector2(math.max(size.X, 0.01), math.max(size.Y, 0.01));
	}
	const s = math.max(size, 0.01);
	return new Vector2(s, s);
}

function makeImageLabel(name: string, parent: Instance): ImageLabel {
	const label = new Instance("ImageLabel");
	label.Name = name;
	label.BackgroundTransparency = 1;
	label.BorderSizePixel = 0;
	label.ScaleType = Enum.ScaleType.Stretch;
	label.Size = UDim2.fromScale(1, 1);
	label.AnchorPoint = new Vector2(0.5, 0.5);
	label.Position = UDim2.fromScale(0.5, 0.5);
	label.Parent = parent;
	return label;
}

function acquireBillboard(): BillboardSlot {
	const folder = getVfxFolder();
	const anchor = getVfxAnchor();
	let slot = billboardPool.pop();
	if (slot === undefined || slot.gui.Parent === undefined) {
		const gui = new Instance("BillboardGui");
		gui.Name = "VfxSprite";
		gui.ResetOnSpawn = false;
		gui.Active = false;
		gui.AlwaysOnTop = false;
		gui.ClipsDescendants = false;
		gui.MaxDistance = 500;
		gui.Adornee = anchor;
		gui.Enabled = false;
		gui.Parent = folder;
		const label = makeImageLabel("Img", gui);
		slot = { gui, label };
	}
	slot.gui.Adornee = anchor;
	slot.gui.Parent = folder;
	slot.gui.MaxDistance = 500;
	slot.gui.LightInfluence = 0;
	slot.gui.Brightness = 2;
	slot.gui.Enabled = true;
	slot.label.Rotation = 0;
	slot.label.ImageTransparency = 0;
	slot.label.ImageColor3 = WHITE;
	return slot;
}

function releaseBillboard(slot: BillboardSlot): void {
	if (slot.gui.Parent === undefined) {
		return;
	}
	slot.gui.Enabled = false;
	slot.gui.StudsOffsetWorldSpace = PARKED_POS;
	slot.label.ImageTransparency = 1;
	slot.label.Rotation = 0;
	if (billboardPool.size() < MAX_POOL_BILLBOARDS) {
		billboardPool.push(slot);
	} else {
		slot.gui.Destroy();
	}
}

function acquireSurface(): SurfaceSlot {
	const folder = getVfxFolder();
	let slot = surfacePool.pop();
	if (slot === undefined || slot.part.Parent === undefined) {
		const part = new Instance("Part");
		part.Name = "VfxSurface";
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.CastShadow = false;
		part.Massless = true;
		part.Transparency = 1;
		part.Size = new Vector3(1, 0.05, 1);
		part.CFrame = PARKED_CF;
		part.Parent = folder;

		const gui = new Instance("SurfaceGui");
		gui.Name = "Gui";
		gui.Adornee = part;
		gui.ResetOnSpawn = false;
		gui.Active = false;
		gui.AlwaysOnTop = false;
		gui.MaxDistance = 500;
		gui.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize;
		gui.CanvasSize = new Vector2(CANVAS_PX, CANVAS_PX);
		gui.Enabled = false;
		gui.Parent = part;

		const label = makeImageLabel("ImgA", gui);
		const label2 = makeImageLabel("ImgB", gui);
		label2.Visible = false;
		slot = { part, gui, label, label2 };
	}
	slot.part.Parent = folder;
	slot.gui.Adornee = slot.part;
	slot.gui.MaxDistance = 500;
	slot.gui.LightInfluence = 0;
	slot.gui.Brightness = 2;
	slot.gui.Enabled = true;
	slot.label.Rotation = 0;
	slot.label.ImageTransparency = 0;
	slot.label.ImageColor3 = WHITE;
	slot.label2.Rotation = 0;
	slot.label2.ImageTransparency = 0;
	slot.label2.ImageColor3 = WHITE;
	slot.label2.Visible = false;
	return slot;
}

function releaseSurface(slot: SurfaceSlot): void {
	if (slot.part.Parent === undefined) {
		return;
	}
	slot.gui.Enabled = false;
	slot.label.ImageTransparency = 1;
	slot.label2.ImageTransparency = 1;
	slot.label2.Visible = false;
	slot.part.CFrame = PARKED_CF;
	if (surfacePool.size() < MAX_POOL_SURFACES) {
		surfacePool.push(slot);
	} else {
		slot.part.Destroy();
	}
}

function applyFrameCrop(label: ImageLabel, sh: Sheet, frameIndex: number, flip: boolean): void {
	const total = sh.cols * sh.rows;
	const idx = math.clamp(math.floor(frameIndex), 0, math.max(0, total - 1));
	const col = idx % sh.cols;
	const row = math.floor(idx / sh.cols);
	const fw = sh.frameSize.X;
	const fh = sh.frameSize.Y;
	const ox = col * fw;
	const oy = row * fh;
	if (flip) {
		label.ImageRectOffset = new Vector2(ox + fw, oy);
		label.ImageRectSize = new Vector2(-fw, fh);
	} else {
		label.ImageRectOffset = new Vector2(ox, oy);
		label.ImageRectSize = new Vector2(fw, fh);
	}
}

function applyItemFrame(item: ActiveSprite): void {
	if (item.billboard !== undefined) {
		applyFrameCrop(item.billboard.label, item.sheet, item.currentFrame, item.flip);
	} else if (item.surface !== undefined) {
		applyFrameCrop(item.surface.label, item.sheet, item.currentFrame, item.flip);
		if (item.surface.label2.Visible) {
			applyFrameCrop(item.surface.label2, item.sheet, item.currentFrame, item.flip);
		}
	}
}

function applyItemTransparency(item: ActiveSprite, transparency: number): void {
	const clamped = math.clamp(transparency, 0, 1);
	if (item.billboard !== undefined) {
		item.billboard.label.ImageTransparency = clamped;
	} else if (item.surface !== undefined) {
		item.surface.label.ImageTransparency = clamped;
		if (item.surface.label2.Visible) {
			item.surface.label2.ImageTransparency = clamped;
		}
	}
}

/** Orients a thin part so local +X runs from `from` to `to` and the Back (+Z) face faces the camera. */
function orientStrip(part: Part, from: Vector3, to: Vector3, width: number): void {
	const delta = to.sub(from);
	const len = delta.Magnitude;
	if (len < 0.001) {
		part.Size = new Vector3(0.05, 0.05, 0.05);
		part.CFrame = new CFrame(from);
		return;
	}
	const mid = from.add(to).mul(0.5);
	const xAxis = delta.div(len);
	const cam = Workspace.CurrentCamera;
	const rawToCam = cam !== undefined ? cam.CFrame.Position.sub(mid) : new Vector3(0, 0, 1);
	let yAxis = rawToCam.Cross(xAxis);
	if (yAxis.Magnitude < 1e-4) {
		const fallback = math.abs(xAxis.Y) > 0.92 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
		yAxis = fallback.Cross(xAxis);
	}
	yAxis = yAxis.Unit;
	const zAxis = xAxis.Cross(yAxis).Unit;
	part.Size = new Vector3(len, math.max(width, 0.05), 0.05);
	part.CFrame = CFrame.fromMatrix(mid, xAxis, yAxis, zAxis);
}

function applyStripScroll(item: ActiveSprite): void {
	const surf = item.surface;
	if (surf === undefined) {
		return;
	}
	const phase = ((item.scrollOffset % 1) + 1) % 1;
	const px = math.floor(phase * CANVAS_PX);
	surf.label.Position = UDim2.fromOffset(px, 0);
	surf.label2.Position = UDim2.fromOffset(px - CANVAS_PX, 0);
}

function applyItemGeometry(item: ActiveSprite, sizeScale: number): void {
	if (item.kind === "billboard" && item.billboard !== undefined) {
		const w = item.baseSize.X * sizeScale;
		const h = item.baseSize.Y * sizeScale;
		item.billboard.gui.Size = new UDim2(w, 0, h, 0);
		item.billboard.gui.StudsOffsetWorldSpace = item.pos;
		item.billboard.label.Rotation = item.rotation;
	} else if (item.kind === "ground" && item.surface !== undefined) {
		const w = math.max(item.baseSize.X * sizeScale, 0.05);
		const d = math.max(item.baseSize.Y * sizeScale, 0.05);
		item.surface.part.Size = new Vector3(w, 0.05, d);
		item.surface.part.CFrame = new CFrame(item.pos).mul(CFrame.Angles(0, math.rad(item.rotation), 0));
	} else if (item.kind === "strip" && item.surface !== undefined) {
		orientStrip(item.surface.part, item.fromPos, item.toPos, item.stripWidth * sizeScale);
	}
}

function computeAlpha(item: ActiveSprite, t: number): number {
	let alpha = 1 - item.baseTransparency;
	if (item.fadeIn > 0 && t < item.fadeIn) {
		alpha *= math.clamp(t / item.fadeIn, 0, 1);
	}
	if (item.fadeOut > 0 && t > 1 - item.fadeOut) {
		alpha *= math.clamp((1 - t) / item.fadeOut, 0, 1);
	}
	return math.clamp(alpha, 0, 1);
}

function ensureSpriteStepper(): void {
	if (stepperStop !== undefined) {
		return;
	}
	stepperStop = addStep((dt) => {
		let hasDead = false;
		const count = activeList.size();
		for (let i = 0; i < count; i += 1) {
			const item = activeList[i];
			if (!item.alive) {
				hasDead = true;
				continue;
			}
			item.elapsed += dt;
			if (item.elapsed >= item.life) {
				item.handle.release(false);
				hasDead = true;
				continue;
			}

			const finiteLife = item.life < 1e8;
			const t = finiteLife ? math.clamp(item.elapsed / item.life, 0, 1) : 0;

			let geometryDirty = item.kind === "strip";
			if (item.velocity.Magnitude > 0 || item.gravity !== 0) {
				if (item.gravity !== 0) {
					item.velocity = new Vector3(item.velocity.X, item.velocity.Y - item.gravity * dt, item.velocity.Z);
				}
				if (item.drag > 0) {
					item.velocity = item.velocity.mul(math.exp(-item.drag * dt));
				}
				const move = item.velocity.mul(dt);
				item.pos = item.pos.add(move);
				if (item.kind === "strip") {
					item.fromPos = item.fromPos.add(move);
					item.toPos = item.toPos.add(move);
				}
				geometryDirty = true;
			}

			if (item.spin !== 0) {
				item.rotation += item.spin * dt;
				geometryDirty = true;
			}

			if (item.flickerInterval > 0) {
				item.flickerAccum += dt;
				if (item.flickerAccum >= item.flickerInterval) {
					item.flickerAccum -= item.flickerInterval;
					item.currentFrame = item.firstFrame + math.random(0, item.frameCount - 1);
					item.rotation = math.random() * 360;
					item.flip = math.random() < 0.5;
					applyItemFrame(item);
					geometryDirty = true;
				}
			} else if (item.animated && item.frameCount > 1) {
				const rawIndex = math.floor(item.elapsed * item.fps) + item.frameOffset;
				const frameInRange = item.loop
					? rawIndex % item.frameCount
					: math.clamp(rawIndex, 0, item.frameCount - 1);
				const targetFrame = item.firstFrame + frameInRange;
				if (targetFrame !== item.currentFrame) {
					item.currentFrame = targetFrame;
					applyItemFrame(item);
				}
			}

			if (item.kind === "strip" && item.scrollSpeed !== 0) {
				item.scrollOffset += item.scrollSpeed * dt;
				applyStripScroll(item);
			}

			const growing = item.grow !== 1 && finiteLife;
			const sizeScale = growing ? 1 + (item.grow - 1) * t : 1;
			if (geometryDirty || growing) {
				applyItemGeometry(item, sizeScale);
			}

			if (finiteLife && (item.fadeIn > 0 || item.fadeOut > 0)) {
				applyItemTransparency(item, 1 - computeAlpha(item, t));
			}
		}

		if (hasDead) {
			for (let i = activeList.size() - 1; i >= 0; i -= 1) {
				if (!activeList[i].alive) {
					activeList.remove(i);
				}
			}
		}

		if (activeList.size() === 0) {
			stepperStop = undefined;
			return false;
		}
		return true;
	});
}

function resolveAnimationConfig(sh: Sheet, options?: SpriteOptions): {
	fps: number;
	firstFrame: number;
	frameCount: number;
	frameOffset: number;
	initialFrame: number;
	animated: boolean;
	life: number;
} {
	const total = math.max(1, sh.cols * sh.rows);
	const fps = math.max(options?.fps !== undefined ? options.fps : 24, 1);
	const rawFirst = options?.frames !== undefined ? options.frames[0] : 0;
	const rawLast = options?.frames !== undefined ? options.frames[1] : total - 1;
	const firstFrame = math.clamp(math.floor(rawFirst), 0, total - 1);
	const lastFrame = math.clamp(math.floor(rawLast), firstFrame, total - 1);
	const frameCount = lastFrame - firstFrame + 1;

	const isRandom = options?.randomFrame === true;
	const flicker = options?.flickerInterval !== undefined && options.flickerInterval > 0;
	const animated = !isRandom && !flicker && frameCount > 1;
	const frameOffset =
		options?.startFrame !== undefined ? math.clamp(math.floor(options.startFrame), 0, frameCount - 1) : 0;
	const initialFrame =
		isRandom || flicker ? firstFrame + math.random(0, frameCount - 1) : firstFrame + frameOffset;

	let life: number;
	if (options?.life !== undefined) {
		life = math.max(options.life, 0.01);
	} else if (animated) {
		life = frameCount / fps;
	} else {
		life = 0.35;
	}

	return { fps, firstFrame, frameCount, frameOffset, initialFrame, animated, life };
}

function makeSpriteHandle(item: ActiveSprite): SpriteHandle {
	return {
		moveTo(pos: Vector3): void {
			if (!item.alive) {
				return;
			}
			item.pos = pos;
			if (item.kind === "billboard" && item.billboard !== undefined) {
				item.billboard.gui.StudsOffsetWorldSpace = pos;
			} else if (item.kind === "ground" && item.surface !== undefined) {
				item.surface.part.CFrame = new CFrame(pos).mul(CFrame.Angles(0, math.rad(item.rotation), 0));
			}
		},
		setRotation(deg: number): void {
			if (!item.alive) {
				return;
			}
			item.rotation = deg;
			if (item.kind === "billboard" && item.billboard !== undefined) {
				item.billboard.label.Rotation = deg;
			} else if (item.kind === "ground" && item.surface !== undefined) {
				item.surface.part.CFrame = new CFrame(item.pos).mul(CFrame.Angles(0, math.rad(deg), 0));
			}
		},
		setSize(size: number | Vector2): void {
			if (!item.alive) {
				return;
			}
			item.baseSize = toSizeVector(size, 4);
			if (item.kind === "strip") {
				item.stripWidth = item.baseSize.Y;
			}
			const t = item.life < 1e8 ? math.clamp(item.elapsed / item.life, 0, 1) : 0;
			const scale = item.grow !== 1 && item.life < 1e8 ? 1 + (item.grow - 1) * t : 1;
			applyItemGeometry(item, scale);
		},
		setFlip(flip: boolean): void {
			if (!item.alive || item.flip === flip) {
				return;
			}
			item.flip = flip;
			applyItemFrame(item);
		},
		setFrame(frame: number): void {
			if (!item.alive) {
				return;
			}
			item.animated = false;
			item.currentFrame = frame;
			applyItemFrame(item);
		},
		setTransparency(transparency: number): void {
			if (!item.alive) {
				return;
			}
			item.baseTransparency = math.clamp(transparency, 0, 1);
			const t = item.life < 1e8 ? math.clamp(item.elapsed / item.life, 0, 1) : 0;
			applyItemTransparency(item, 1 - computeAlpha(item, t));
		},
		destroy(): void {
			if (item.alive) {
				item.handle.release(false);
			}
		},
		isAlive(): boolean {
			return item.alive;
		},
	};
}

/** Camera-facing cel-shaded sprite or flipbook at a world position. */
export function sprite(name: TextureName, at: Vector3, options?: SpriteOptions): SpriteHandle {
	const sh = sheet(name);
	if (sh === undefined) {
		return DEAD_HANDLE;
	}
	const anim = resolveAnimationConfig(sh, options);
	let slotRef: BillboardSlot | undefined;
	let itemRef: ActiveSprite | undefined;
	// Register before acquiring so budget eviction recycles an instance back into the pool first.
	const handle = registerEffect({ sprites: 1 }, () => {
		if (itemRef !== undefined) {
			itemRef.alive = false;
		}
		if (slotRef !== undefined) {
			releaseBillboard(slotRef);
		}
	});
	const slot = acquireBillboard();
	slotRef = slot;
	slot.gui.Brightness = options?.brightness !== undefined ? options.brightness : 2;
	slot.gui.LightInfluence = options?.lightInfluence !== undefined ? options.lightInfluence : 0;
	slot.label.ImageContent = sh.content;
	slot.label.ImageColor3 = options?.tint !== undefined ? options.tint : WHITE;

	const baseSize = toSizeVector(options?.size, 4);
	const item: ActiveSprite = {
		kind: "billboard",
		alive: true,
		handle,
		sheet: sh,
		billboard: slot,
		pos: at,
		fromPos: at,
		toPos: at,
		baseSize,
		stripWidth: baseSize.Y,
		grow: options?.grow !== undefined ? options.grow : 1,
		rotation: options?.rotation !== undefined ? options.rotation : 0,
		spin: options?.spin !== undefined ? options.spin : 0,
		velocity: options?.velocity !== undefined ? options.velocity : Vector3.zero,
		drag: options?.drag !== undefined ? math.max(options.drag, 0) : 0,
		gravity: options?.gravity !== undefined ? options.gravity : 0,
		life: anim.life,
		elapsed: 0,
		fps: anim.fps,
		loop: options?.loop === true,
		firstFrame: anim.firstFrame,
		frameCount: anim.frameCount,
		frameOffset: anim.frameOffset,
		animated: anim.animated,
		flickerInterval: options?.flickerInterval !== undefined ? math.max(options.flickerInterval, 0) : 0,
		flickerAccum: 0,
		currentFrame: anim.initialFrame,
		flip: options?.flip === true,
		fadeIn: options?.fadeIn !== undefined ? math.clamp(options.fadeIn, 0, 1) : 0,
		fadeOut: options?.fadeOut !== undefined ? math.clamp(options.fadeOut, 0, 1) : 0,
		baseTransparency: options?.transparency !== undefined ? math.clamp(options.transparency, 0, 1) : 0,
		scrollSpeed: 0,
		scrollOffset: 0,
	};
	itemRef = item;

	applyItemFrame(item);
	applyItemGeometry(item, 1);
	applyItemTransparency(item, 1 - computeAlpha(item, 0));

	activeList.push(item);
	ensureSpriteStepper();
	return makeSpriteHandle(item);
}

/** Flat cel-shaded sprite lying on the ground (Top face SurfaceGui), rotated around Y. */
export function groundSprite(name: TextureName, at: Vector3, radius: number, options?: SpriteOptions): SpriteHandle {
	const sh = sheet(name);
	if (sh === undefined) {
		return DEAD_HANDLE;
	}
	const floor = groundBelow(at);
	const groundPos = (floor !== undefined ? floor : at).add(new Vector3(0, 0.08, 0));
	const diameter = math.max(radius * 2, 0.2);

	const anim = resolveAnimationConfig(sh, options);
	let slotRef: SurfaceSlot | undefined;
	let itemRef: ActiveSprite | undefined;
	const handle = registerEffect({ sprites: 1 }, () => {
		if (itemRef !== undefined) {
			itemRef.alive = false;
		}
		if (slotRef !== undefined) {
			releaseSurface(slotRef);
		}
	});
	const slot = acquireSurface();
	slotRef = slot;
	slot.gui.Face = Enum.NormalId.Top;
	slot.gui.ClipsDescendants = false;
	slot.gui.Brightness = options?.brightness !== undefined ? options.brightness : 2;
	slot.gui.LightInfluence = options?.lightInfluence !== undefined ? options.lightInfluence : 0;

	const tint = options?.tint !== undefined ? options.tint : WHITE;
	slot.label.AnchorPoint = new Vector2(0.5, 0.5);
	slot.label.Position = UDim2.fromScale(0.5, 0.5);
	slot.label.Size = UDim2.fromScale(1, 1);
	slot.label.ImageContent = sh.content;
	slot.label.ImageColor3 = tint;
	slot.label2.Visible = false;

	const baseSize = options?.size !== undefined ? toSizeVector(options.size, diameter) : new Vector2(diameter, diameter);
	const item: ActiveSprite = {
		kind: "ground",
		alive: true,
		handle,
		sheet: sh,
		surface: slot,
		pos: groundPos,
		fromPos: groundPos,
		toPos: groundPos,
		baseSize,
		stripWidth: baseSize.Y,
		grow: options?.grow !== undefined ? options.grow : 1,
		rotation: options?.rotation !== undefined ? options.rotation : 0,
		spin: options?.spin !== undefined ? options.spin : 0,
		velocity: options?.velocity !== undefined ? options.velocity : Vector3.zero,
		drag: options?.drag !== undefined ? math.max(options.drag, 0) : 0,
		gravity: options?.gravity !== undefined ? options.gravity : 0,
		life: anim.life,
		elapsed: 0,
		fps: anim.fps,
		loop: options?.loop === true,
		firstFrame: anim.firstFrame,
		frameCount: anim.frameCount,
		frameOffset: anim.frameOffset,
		animated: anim.animated,
		flickerInterval: options?.flickerInterval !== undefined ? math.max(options.flickerInterval, 0) : 0,
		flickerAccum: 0,
		currentFrame: anim.initialFrame,
		flip: options?.flip === true,
		fadeIn: options?.fadeIn !== undefined ? math.clamp(options.fadeIn, 0, 1) : 0,
		fadeOut: options?.fadeOut !== undefined ? math.clamp(options.fadeOut, 0, 1) : 0,
		baseTransparency: options?.transparency !== undefined ? math.clamp(options.transparency, 0, 1) : 0,
		scrollSpeed: 0,
		scrollOffset: 0,
	};
	itemRef = item;

	applyItemFrame(item);
	applyItemGeometry(item, 1);
	applyItemTransparency(item, 1 - computeAlpha(item, 0));

	activeList.push(item);
	ensureSpriteStepper();
	return makeSpriteHandle(item);
}

/** Camera-facing textured ribbon between two 3D points (bolts, fire trails, dragon body). */
export function strip(
	name: TextureName,
	from: Vector3,
	to: Vector3,
	width: number,
	options?: StripOptions,
): StripHandle {
	const sh = sheet(name);
	if (sh === undefined) {
		return DEAD_STRIP_HANDLE;
	}
	const anim = resolveAnimationConfig(sh, options);
	let slotRef: SurfaceSlot | undefined;
	let itemRef: ActiveSprite | undefined;
	const handle = registerEffect({ sprites: 1 }, () => {
		if (itemRef !== undefined) {
			itemRef.alive = false;
		}
		if (slotRef !== undefined) {
			releaseSurface(slotRef);
		}
	});
	const slot = acquireSurface();
	slotRef = slot;
	const scrollSpeed = options?.scrollSpeed !== undefined ? options.scrollSpeed : 0;
	const scrollOffset = options?.scrollOffset !== undefined ? options.scrollOffset : 0;
	const scrolling = scrollSpeed !== 0;

	slot.gui.Face = Enum.NormalId.Back;
	slot.gui.ClipsDescendants = true;
	slot.gui.Brightness = options?.brightness !== undefined ? options.brightness : 2.2;
	slot.gui.LightInfluence = options?.lightInfluence !== undefined ? options.lightInfluence : 0;

	const tint = options?.tint !== undefined ? options.tint : WHITE;
	slot.label.AnchorPoint = Vector2.zero;
	slot.label.Size = UDim2.fromOffset(CANVAS_PX, CANVAS_PX);
	slot.label.Position = UDim2.fromOffset(0, 0);
	slot.label.ImageContent = sh.content;
	slot.label.ImageColor3 = tint;

	slot.label2.AnchorPoint = Vector2.zero;
	slot.label2.Size = UDim2.fromOffset(CANVAS_PX, CANVAS_PX);
	slot.label2.ImageContent = sh.content;
	slot.label2.ImageColor3 = tint;
	slot.label2.Visible = scrolling;

	const safeWidth = math.max(width, 0.05);
	const mid = from.add(to).mul(0.5);
	const item: ActiveSprite = {
		kind: "strip",
		alive: true,
		handle,
		sheet: sh,
		surface: slot,
		pos: mid,
		fromPos: from,
		toPos: to,
		baseSize: new Vector2(to.sub(from).Magnitude, safeWidth),
		stripWidth: safeWidth,
		grow: options?.grow !== undefined ? options.grow : 1,
		rotation: 0,
		spin: 0,
		velocity: options?.velocity !== undefined ? options.velocity : Vector3.zero,
		drag: options?.drag !== undefined ? math.max(options.drag, 0) : 0,
		gravity: options?.gravity !== undefined ? options.gravity : 0,
		life: anim.life,
		elapsed: 0,
		fps: anim.fps,
		loop: options?.loop === true,
		firstFrame: anim.firstFrame,
		frameCount: anim.frameCount,
		frameOffset: anim.frameOffset,
		animated: anim.animated,
		flickerInterval: options?.flickerInterval !== undefined ? math.max(options.flickerInterval, 0) : 0,
		flickerAccum: 0,
		currentFrame: anim.initialFrame,
		flip: options?.flip === true,
		fadeIn: options?.fadeIn !== undefined ? math.clamp(options.fadeIn, 0, 1) : 0,
		fadeOut: options?.fadeOut !== undefined ? math.clamp(options.fadeOut, 0, 1) : 0,
		baseTransparency: options?.transparency !== undefined ? math.clamp(options.transparency, 0, 1) : 0,
		scrollSpeed,
		scrollOffset,
	};
	itemRef = item;

	applyItemFrame(item);
	if (scrolling) {
		applyStripScroll(item);
	}
	applyItemGeometry(item, 1);
	applyItemTransparency(item, 1 - computeAlpha(item, 0));

	activeList.push(item);
	ensureSpriteStepper();

	const baseHandle = makeSpriteHandle(item);
	return {
		moveTo(pos: Vector3): void {
			if (!item.alive) {
				return;
			}
			const offset = pos.sub(item.pos);
			item.pos = pos;
			item.fromPos = item.fromPos.add(offset);
			item.toPos = item.toPos.add(offset);
			applyItemGeometry(item, 1);
		},
		setRotation(deg: number): void {
			baseHandle.setRotation(deg);
		},
		setSize(size: number | Vector2): void {
			baseHandle.setSize(size);
		},
		setFlip(flip: boolean): void {
			baseHandle.setFlip(flip);
		},
		setFrame(frame: number): void {
			baseHandle.setFrame(frame);
		},
		setTransparency(transparency: number): void {
			baseHandle.setTransparency(transparency);
		},
		setEndpoints(nextFrom: Vector3, nextTo: Vector3, nextWidth?: number): void {
			if (!item.alive) {
				return;
			}
			item.fromPos = nextFrom;
			item.toPos = nextTo;
			item.pos = nextFrom.add(nextTo).mul(0.5);
			if (nextWidth !== undefined) {
				item.stripWidth = math.max(nextWidth, 0.05);
			}
			const t = item.life < 1e8 ? math.clamp(item.elapsed / item.life, 0, 1) : 0;
			const scale = item.grow !== 1 && item.life < 1e8 ? 1 + (item.grow - 1) * t : 1;
			applyItemGeometry(item, scale);
		},
		destroy(): void {
			baseHandle.destroy();
		},
		isAlive(): boolean {
			return baseHandle.isAlive();
		},
	};
}
