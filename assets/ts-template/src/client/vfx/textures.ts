import { AssetService, RunService } from "@rbxts/services";
import bolt from "./tex/bolt";
import dragonHead from "./tex/dragonHead";
import electric from "./tex/electric";
import explosion from "./tex/explosion";
import fire from "./tex/fire";
import fireTrail from "./tex/fireTrail";
import flames from "./tex/flames";
import impact from "./tex/impact";
import ring from "./tex/ring";
import smoke from "./tex/smoke";
import spark from "./tex/spark";

/**
 * Hand-drawn VFX textures kept inside the game (no upload). They work on ImageLabels (BillboardGui,
 * SurfaceGui) and Decals, NOT on ParticleEmitter, Beam or Trail: use those only with rbxasset textures.
 */
export const SHEETS = {
	fire: { cols: 4, rows: 4, packed: fire },
	explosion: { cols: 4, rows: 4, packed: explosion },
	smoke: { cols: 4, rows: 4, packed: smoke },
	flames: { cols: 2, rows: 2, packed: flames },
	electric: { cols: 2, rows: 2, packed: electric },
	spark: { cols: 1, rows: 1, packed: spark },
	impact: { cols: 1, rows: 1, packed: impact },
	ring: { cols: 1, rows: 1, packed: ring },
	bolt: { cols: 1, rows: 1, packed: bolt },
	fireTrail: { cols: 1, rows: 1, packed: fireTrail },
	dragonHead: { cols: 1, rows: 1, packed: dragonHead },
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

/** The decoded sheet, or undefined if this device could not make it (then draw without it). */
export function sheet(name: TextureName): Sheet | undefined {
	const ready = decoded.get(name);
	if (ready !== undefined) {
		return ready;
	}
	const [ok, made] = pcall(decode, name);
	if (!ok) {
		warn(`VFX texture ${name}: ${tostring(made)}`);
		return undefined;
	}
	decoded.set(name, made);
	return made;
}

/** Decodes every texture, one per frame, so the first attack does not stutter. */
export function preloadTextures(): void {
	task.spawn(() => {
		for (const [name] of pairs(SHEETS)) {
			sheet(name);
			RunService.Heartbeat.Wait();
		}
	});
}
