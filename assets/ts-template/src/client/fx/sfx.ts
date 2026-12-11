import { ContentProvider, RunService, SoundService, Workspace } from "@rbxts/services";

export type SfxName =
	| "hover"
	| "click"
	| "select"
	| "openWindow"
	| "closeWindow"
	| "purchase"
	| "error"
	| "notification"
	| "coin"
	| "levelMax"
	| "music"
	| "charge"
	| "thunderHit"
	| "fireWhoosh"
	| "explosion"
	| "swing"
	| "punchHit"
	| "heavyHit"
	| "block"
	| "guardBreak";

interface SoundDef {
	readonly id: number;
	readonly volume: number;
	readonly pitch: number;
	readonly pitchJitter: number;
	readonly maxVoices: number;
	readonly minGap: number;
}

/** Roblox catalogue sounds (free for any experience). */
const SOUNDS: Record<SfxName, SoundDef> = {
	hover: { id: 17208339919, volume: 0.14, pitch: 1, pitchJitter: 0, maxVoices: 2, minGap: 0.04 },
	click: { id: 15675032796, volume: 0.45, pitch: 1, pitchJitter: 0.02, maxVoices: 4, minGap: 0.03 },
	select: { id: 17208396156, volume: 0.45, pitch: 1, pitchJitter: 0.02, maxVoices: 4, minGap: 0.03 },
	openWindow: { id: 15675028888, volume: 0.5, pitch: 1, pitchJitter: 0, maxVoices: 2, minGap: 0.08 },
	closeWindow: { id: 15675012262, volume: 0.45, pitch: 1, pitchJitter: 0, maxVoices: 2, minGap: 0.08 },
	purchase: { id: 17208380755, volume: 0.6, pitch: 1, pitchJitter: 0, maxVoices: 3, minGap: 0.08 },
	error: { id: 17208214688, volume: 0.55, pitch: 1, pitchJitter: 0, maxVoices: 3, minGap: 0.1 },
	notification: { id: 17208361335, volume: 0.25, pitch: 1, pitchJitter: 0, maxVoices: 3, minGap: 0.12 },
	coin: { id: 12221967, volume: 0.5, pitch: 1.6, pitchJitter: 0.04, maxVoices: 8, minGap: 0.025 },
	levelMax: { id: 12222253, volume: 0.65, pitch: 1, pitchJitter: 0, maxVoices: 2, minGap: 0.2 },
	music: { id: 1842203247, volume: 0.3, pitch: 1, pitchJitter: 0, maxVoices: 1, minGap: 0 },
	charge: { id: 9119100090, volume: 0.75, pitch: 1, pitchJitter: 0.03, maxVoices: 4, minGap: 0.08 },
	thunderHit: { id: 9117982449, volume: 0.95, pitch: 0.8, pitchJitter: 0.04, maxVoices: 4, minGap: 0.08 },
	fireWhoosh: { id: 9126229255, volume: 0.85, pitch: 1, pitchJitter: 0.05, maxVoices: 6, minGap: 0.06 },
	swing: { id: 9120742716, volume: 0.55, pitch: 1, pitchJitter: 0.06, maxVoices: 6, minGap: 0.04 },
	punchHit: { id: 9113487543, volume: 0.8, pitch: 1, pitchJitter: 0.08, maxVoices: 6, minGap: 0.04 },
	heavyHit: { id: 9113566123, volume: 0.95, pitch: 1, pitchJitter: 0.04, maxVoices: 4, minGap: 0.06 },
	block: { id: 9119747138, volume: 0.5, pitch: 1.25, pitchJitter: 0.06, maxVoices: 4, minGap: 0.05 },
	guardBreak: { id: 9114590297, volume: 0.7, pitch: 1.1, pitchJitter: 0.04, maxVoices: 2, minGap: 0.1 },
	explosion: { id: 9117982781, volume: 1, pitch: 1, pitchJitter: 0.04, maxVoices: 4, minGap: 0.08 },
};

export interface PlaySfxOptions {
	pitch?: number;
	volume?: number;
}

interface VoicePool {
	voices: Array<Sound>;
	nextIndex: number;
}

interface SpatialVoice {
	attachment: Attachment;
	sound: Sound;
}

interface SpatialPool {
	voices: Array<SpatialVoice>;
	nextIndex: number;
}

let initialized = false;
let musicGroup: SoundGroup | undefined;
let effectsGroup: SoundGroup | undefined;
let sfxFolder: Folder | undefined;
let musicSound: Sound | undefined;
let touchMode = false;

const pools2D = new Map<SfxName, VoicePool>();
const pools3D = new Map<SfxName, SpatialPool>();
const lastPlayedAt = new Map<SfxName, number>();

// Music fade-in and ducking envelope driven only while transitioning.
let musicFade = 0;
let musicFadeTarget = 0;
let musicFadeSpeed = 0.5;
let musicDuck = 1;
let musicDuckTarget = 1;
let musicDuckHoldUntil = 0;
let musicStepConn: RBXScriptConnection | undefined;

function assetUri(id: number): string {
	return `rbxassetid://${id}`;
}

function perceptualVolume(linear: number): number {
	const clamped = math.clamp(linear, 0, 1);
	return clamped * clamped;
}

function getOrCreateGroup(name: string): SoundGroup {
	const existing = SoundService.FindFirstChild(name);
	if (existing !== undefined && existing.IsA("SoundGroup")) {
		return existing;
	}
	const group = new Instance("SoundGroup");
	group.Name = name;
	group.Parent = SoundService;
	return group;
}

function applyMusicVolume(): void {
	if (musicSound !== undefined) {
		musicSound.Volume = SOUNDS.music.volume * musicFade * musicDuck;
	}
}

function stopMusicStepper(): void {
	if (musicStepConn !== undefined) {
		musicStepConn.Disconnect();
		musicStepConn = undefined;
	}
}

function ensureMusicStepper(): void {
	if (musicStepConn !== undefined) {
		return;
	}
	musicStepConn = RunService.RenderStepped.Connect((dt) => {
		const stepDt = math.min(dt, 0.05);
		let moving = false;

		if (math.abs(musicFadeTarget - musicFade) > 0.001) {
			const dir = musicFadeTarget > musicFade ? 1 : -1;
			musicFade = math.clamp(musicFade + dir * musicFadeSpeed * stepDt, 0, 1);
			if ((dir > 0 && musicFade >= musicFadeTarget) || (dir < 0 && musicFade <= musicFadeTarget)) {
				musicFade = musicFadeTarget;
			} else {
				moving = true;
			}
		}

		const now = os.clock();
		if (musicDuckHoldUntil > 0 && now >= musicDuckHoldUntil) {
			musicDuckHoldUntil = 0;
			musicDuckTarget = 1;
		}
		if (musicDuckHoldUntil > 0) {
			moving = true;
		}

		if (math.abs(musicDuckTarget - musicDuck) > 0.001) {
			const rate = musicDuckTarget < musicDuck ? 8 : 2.5;
			const alpha = 1 - math.exp(-rate * stepDt);
			musicDuck = musicDuck + (musicDuckTarget - musicDuck) * alpha;
			if (math.abs(musicDuckTarget - musicDuck) <= 0.002) {
				musicDuck = musicDuckTarget;
			} else {
				moving = true;
			}
		}

		applyMusicVolume();

		if (!moving) {
			stopMusicStepper();
		}
	});
}

function duckMusic(reductionFraction: number, holdSeconds: number): void {
	if (musicSound === undefined) {
		return;
	}
	musicDuckTarget = math.clamp(1 - reductionFraction, 0, 1);
	musicDuckHoldUntil = os.clock() + holdSeconds;
	ensureMusicStepper();
}

function makeSound(name: SfxName, group: SoundGroup, parent: Instance): Sound {
	const def = SOUNDS[name];
	const sound = new Instance("Sound");
	sound.Name = name;
	sound.SoundId = assetUri(def.id);
	sound.Volume = def.volume;
	sound.PlaybackSpeed = def.pitch;
	sound.SoundGroup = group;
	sound.Parent = parent;
	return sound;
}

function get2DVoice(name: SfxName): Sound | undefined {
	if (!initialized) {
		initSfx();
	}
	if (effectsGroup === undefined || sfxFolder === undefined) {
		return undefined;
	}
	const def = SOUNDS[name];
	let pool = pools2D.get(name);
	if (pool === undefined) {
		pool = { voices: [], nextIndex: 0 };
		pools2D.set(name, pool);
	}

	// Prefer a voice that is not currently playing before reusing round-robin.
	for (const voice of pool.voices) {
		if (!voice.IsPlaying) {
			return voice;
		}
	}
	if (pool.voices.size() < def.maxVoices) {
		const created = makeSound(name, effectsGroup, sfxFolder);
		pool.voices.push(created);
		return created;
	}

	const reused = pool.voices[pool.nextIndex];
	pool.nextIndex = (pool.nextIndex + 1) % pool.voices.size();
	return reused;
}

function get3DVoice(name: SfxName): SpatialVoice | undefined {
	if (!initialized) {
		initSfx();
	}
	if (effectsGroup === undefined) {
		return undefined;
	}
	const terrain = Workspace.Terrain;
	const def = SOUNDS[name];
	let pool = pools3D.get(name);
	if (pool === undefined) {
		pool = { voices: [], nextIndex: 0 };
		pools3D.set(name, pool);
	}

	for (const voice of pool.voices) {
		if (!voice.sound.IsPlaying) {
			return voice;
		}
	}
	if (pool.voices.size() < def.maxVoices) {
		const attachment = new Instance("Attachment");
		attachment.Name = `Sfx_${name}`;
		attachment.Parent = terrain;
		const sound = makeSound(name, effectsGroup, attachment);
		sound.RollOffMode = Enum.RollOffMode.InverseTapered;
		sound.RollOffMinDistance = 12;
		sound.RollOffMaxDistance = 90;
		const created: SpatialVoice = { attachment, sound };
		pool.voices.push(created);
		return created;
	}

	const reused = pool.voices[pool.nextIndex];
	pool.nextIndex = (pool.nextIndex + 1) % pool.voices.size();
	return reused;
}

function computePitch(def: SoundDef, overridePitch: number | undefined): number {
	const base = overridePitch !== undefined ? overridePitch : def.pitch;
	if (def.pitchJitter <= 0) {
		return base;
	}
	const offset = (math.random() * 2 - 1) * def.pitchJitter;
	return math.max(0.1, base * (1 + offset));
}

export function initSfx(): void {
	if (initialized) {
		return;
	}
	initialized = true;

	musicGroup = getOrCreateGroup("Music");
	effectsGroup = getOrCreateGroup("Effects");

	const existingFolder = SoundService.FindFirstChild("ClientSfxPool");
	if (existingFolder !== undefined && existingFolder.IsA("Folder")) {
		sfxFolder = existingFolder;
	} else {
		const folder = new Instance("Folder");
		folder.Name = "ClientSfxPool";
		folder.Parent = SoundService;
		sfxFolder = folder;
	}

	// Preload all sounds in the background; a failed asset never interrupts gameplay.
	const preloadList: Array<Sound> = [];
	const names: Array<SfxName> = [
		"hover",
		"click",
		"select",
		"openWindow",
		"closeWindow",
		"purchase",
		"error",
		"notification",
		"coin",
		"levelMax",
		"music",
		"charge",
		"thunderHit",
		"fireWhoosh",
		"explosion",
	];
	for (const name of names) {
		const group = name === "music" ? musicGroup : effectsGroup;
		const sample = makeSound(name, group, sfxFolder);
		if (name === "music") {
			sample.Looped = true;
			sample.Volume = 0;
			musicSound = sample;
		} else {
			pools2D.set(name, { voices: [sample], nextIndex: 0 });
		}
		preloadList.push(sample);
	}

	task.spawn(() => {
		pcall(() => {
			ContentProvider.PreloadAsync(preloadList);
		});
	});
}

export function setTouchInputMode(isTouch: boolean): void {
	touchMode = isTouch;
}

export function setAudioSettings(musicLinear: number, effectsLinear: number): void {
	if (!initialized) {
		initSfx();
	}
	if (musicGroup !== undefined) {
		musicGroup.Volume = perceptualVolume(musicLinear);
	}
	if (effectsGroup !== undefined) {
		effectsGroup.Volume = perceptualVolume(effectsLinear);
	}
}

export function startMusic(): void {
	if (!initialized) {
		initSfx();
	}
	if (musicSound === undefined) {
		return;
	}
	musicFade = 0;
	musicFadeTarget = 1;
	musicFadeSpeed = 1 / 2;
	applyMusicVolume();
	pcall(() => {
		if (musicSound !== undefined && !musicSound.IsPlaying) {
			musicSound.Play();
		}
	});
	ensureMusicStepper();
}

export function playSfx(name: Exclude<SfxName, "music">, opts?: PlaySfxOptions): void {
	if (name === "hover" && touchMode) {
		return;
	}
	const def = SOUNDS[name];
	const now = os.clock();
	const prev = lastPlayedAt.get(name);
	if (prev !== undefined && now - prev < def.minGap) {
		return;
	}
	lastPlayedAt.set(name, now);

	const voice = get2DVoice(name);
	if (voice === undefined) {
		return;
	}

	const volumeScale = opts?.volume !== undefined ? opts.volume : 1;
	voice.Volume = def.volume * volumeScale;
	voice.PlaybackSpeed = computePitch(def, opts?.pitch);
	voice.TimePosition = 0;

	if (name === "levelMax") {
		duckMusic(0.4, 1);
	}

	pcall(() => {
		voice.Play();
	});
}

export function playSfxAt(name: Exclude<SfxName, "music">, position: Vector3, opts?: PlaySfxOptions): void {
	if (name === "hover" && touchMode) {
		return;
	}
	const def = SOUNDS[name];
	const now = os.clock();
	const prev = lastPlayedAt.get(name);
	if (prev !== undefined && now - prev < def.minGap) {
		return;
	}
	lastPlayedAt.set(name, now);

	const voice = get3DVoice(name);
	if (voice === undefined) {
		return;
	}

	voice.attachment.WorldPosition = position;
	const volumeScale = opts?.volume !== undefined ? opts.volume : 1;
	voice.sound.Volume = def.volume * volumeScale;
	voice.sound.PlaybackSpeed = computePitch(def, opts?.pitch);
	voice.sound.TimePosition = 0;

	if (name === "levelMax") {
		duckMusic(0.4, 1);
	}

	pcall(() => {
		voice.sound.Play();
	});
}
