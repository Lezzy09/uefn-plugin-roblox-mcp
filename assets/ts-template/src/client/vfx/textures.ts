import { AssetService, ContentProvider, RunService } from "@rbxts/services";
import { TEXTURE_IDS } from "./textureIds";
import bolt from "./tex/bolt";
import dragonHead from "./tex/dragonHead";
import electric from "./tex/electric";
import explosion from "./tex/explosion";
import fire from "./tex/fire";
import fireTrail from "./tex/fireTrail";
import flames from "./tex/flames";
import impact from "./tex/impact";
import ring from "./tex/ring";
import scorchBolt from "./tex/scorchBolt";
import scorchFire from "./tex/scorchFire";
import smoke from "./tex/smoke";
import spark from "./tex/spark";

/**
 * Hand-drawn VFX textures kept inside the game (no upload). They work on ImageLabels (BillboardGui,
 * SurfaceGui) and Decals, NOT on ParticleEmitter, Beam or Trail: use those only with rbxasset textures.
 */
export const SHEETS = {
	fire: { cols: 4, rows: 4, width: 512, height: 512, packed: fire },
	explosion: { cols: 4, rows: 4, width: 1024, height: 1024, packed: explosion },
	smoke: { cols: 4, rows: 4, width: 512, height: 512, packed: smoke },
	flames: { cols: 2, rows: 2, width: 512, height: 512, packed: flames },
	electric: { cols: 2, rows: 2, width: 512, height: 512, packed: electric },
	spark: { cols: 1, rows: 1, width: 128, height: 128, packed: spark },
	impact: { cols: 1, rows: 1, width: 256, height: 256, packed: impact },
	ring: { cols: 1, rows: 1, width: 512, height: 512, packed: ring },
	bolt: { cols: 1, rows: 1, width: 1024, height: 128, packed: bolt },
	fireTrail: { cols: 1, rows: 1, width: 1024, height: 256, packed: fireTrail },
	dragonHead: { cols: 1, rows: 1, width: 512, height: 512, packed: dragonHead },
	scorchBolt: { cols: 1, rows: 1, width: 512, height: 512, packed: scorchBolt },
	scorchFire: { cols: 1, rows: 1, width: 512, height: 512, packed: scorchFire },
};

export type TextureName = keyof typeof SHEETS;

export interface Sheet {
	content: Content;
	/** Pixels of the whole image. */
	size: Vector2;
	cols: number;
	rows: number;
	/** Pixels of one frame. */
	frameSize: Vector2;
}

const EncodingService = game.GetService("EncodingService");
const PALETTE_BYTES = 1024;
const decoded = new Map<TextureName, Sheet>();

/** u16 width, u16 height, palette (256 RGBA colours), then one byte per pixel. */
function decode(name: TextureName): Sheet {
	const info = SHEETS[name];
	const raw = EncodingService.DecompressBuffer(
		EncodingService.Base64Decode(buffer.fromstring(info.packed)),
		Enum.CompressionAlgorithm.Zstd,
	);
	const width = buffer.readu16(raw, 0);
	const height = buffer.readu16(raw, 2);
	const count = width * height;
	const pixels = buffer.create(count * 4);
	for (let i = 0; i < count; i++) {
		buffer.writeu32(pixels, i * 4, buffer.readu32(raw, 4 + buffer.readu8(raw, 4 + PALETTE_BYTES + i) * 4));
	}
	const size = new Vector2(width, height);
	const image = AssetService.CreateEditableImage({ Size: size });
	image.WritePixelsBuffer(Vector2.zero, size, pixels);
	return {
		content: Content.fromObject(image),
		size,
		cols: info.cols,
		rows: info.rows,
		frameSize: new Vector2(width / info.cols, height / info.rows),
	};
}

/** Uploaded images Roblox would not load (moderation, deleted): use the copy in the code instead. */
const refused = new Set<TextureName>();

function uploaded(name: TextureName): Sheet | undefined {
	const id = TEXTURE_IDS[name];
	if (id === undefined || id === "" || refused.has(name)) {
		return undefined;
	}
	const info = SHEETS[name];
	const size = new Vector2(info.width, info.height);
	return {
		content: Content.fromUri(id),
		size,
		cols: info.cols,
		rows: info.rows,
		frameSize: new Vector2(info.width / info.cols, info.height / info.rows),
	};
}

/** The sheet: the published image when there is one, else decoded from the code; undefined if neither works. */
export function sheet(name: TextureName): Sheet | undefined {
	const ready = decoded.get(name);
	if (ready !== undefined) {
		return ready;
	}
	const published = uploaded(name);
	if (published !== undefined) {
		decoded.set(name, published);
		return published;
	}
	const [ok, made] = pcall(decode, name);
	if (!ok) {
		warn(`VFX texture ${name}: ${tostring(made)}`);
		return undefined;
	}
	decoded.set(name, made);
	return made;
}

/**
 * Loads every texture before the first attack: published images are downloaded (a refused one falls back to
 * the copy in the code), the others are decoded one per frame so nothing stutters.
 */
export function preloadTextures(): void {
	task.spawn(() => {
		const ids = new Array<string>();
		const byId = new Map<string, TextureName>();
		for (const [name] of pairs(SHEETS)) {
			const id = TEXTURE_IDS[name];
			if (id !== undefined && id !== "") {
				ids.push(id);
				byId.set(id, name);
			}
		}
		if (ids.size() > 0) {
			ContentProvider.PreloadAsync(ids, (id, status) => {
				const name = byId.get(id);
				if (name !== undefined && status === Enum.AssetFetchStatus.Failure) {
					refused.add(name);
					decoded.delete(name);
				}
			});
		}
		for (const [name] of pairs(SHEETS)) {
			sheet(name);
			RunService.Heartbeat.Wait();
		}
	});
}
