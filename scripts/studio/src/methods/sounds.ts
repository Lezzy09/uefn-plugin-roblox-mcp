import { expectOptionalInteger, expectString, fail } from "../context";

const AssetService = game.GetService("AssetService");

/** Uploaded by Roblox or licensed by Roblox for every experience. Other uploads may be copied from anywhere. */
const SAFE_ARTISTS = ["Roblox", "Pro Sound Effects"];

interface SoundRow {
	id: string;
	title: string;
	artist: string;
	seconds: number;
}

function search(query: string, artist: string | undefined, music: boolean, maxSeconds: number): Array<SoundRow> {
	const params = new Instance("AudioSearchParams");
	params.SearchKeyword = query;
	params.AudioSubType = music ? Enum.AudioSubType.Music : Enum.AudioSubType.SoundEffect;
	params.MinDuration = 0;
	params.MaxDuration = maxSeconds;
	if (artist !== undefined) {
		params.Artist = artist;
	}
	const [ok, pages] = pcall(() => AssetService.SearchAudio(params));
	if (!ok) {
		fail(`Roblox's sound search failed: ${tostring(pages)}`);
	}
	const rows: Array<SoundRow> = [];
	for (const raw of pages.GetCurrentPage()) {
		const row = raw as unknown as { Id: number | string; Title: string; Artist: string; Duration: number };
		if (artist === undefined || row.Artist === artist) {
			rows.push({ id: tostring(row.Id), title: row.Title, artist: row.Artist, seconds: row.Duration });
		}
	}
	return rows;
}

/** Keep the sounds that really load here, with their true length. */
function loadable(rows: Array<SoundRow>, limit: number): Array<SoundRow> {
	const holder = new Instance("Folder");
	holder.Name = "DuckySoundCheck";
	holder.Archivable = false;
	holder.Parent = game.GetService("SoundService");
	const sounds = rows.map((row) => {
		const sound = new Instance("Sound");
		sound.SoundId = `rbxassetid://${row.id}`;
		sound.Parent = holder;
		return sound;
	});
	const start = os.clock();
	while (sounds.some((sound) => !sound.IsLoaded) && os.clock() - start < 4) {
		task.wait(0.05);
	}
	const out: Array<SoundRow> = [];
	rows.forEach((row, i) => {
		if (sounds[i].IsLoaded && out.size() < limit) {
			out.push({ ...row, seconds: math.round(sounds[i].TimeLength * 100) / 100 });
		}
	});
	holder.Destroy();
	return out;
}

export function handleSounds(params: Record<string, unknown>): unknown {
	const query = expectString(params["query"], "query");
	const music = params["music"] === true;
	const limit = expectOptionalInteger(params["limit"], "limit", 10, 1, 30);
	const maxSeconds = expectOptionalInteger(params["max_seconds"], "max_seconds", music ? 300 : 5, 1, 600);
	const rows: Array<SoundRow> = [];
	if (music) {
		// Music in this search is licensed by Roblox or released by its artist for experiences.
		search(query, undefined, true, maxSeconds).forEach((row) => rows.push(row));
	} else {
		for (const artist of SAFE_ARTISTS) {
			search(query, artist, false, maxSeconds).forEach((row) => rows.push(row));
		}
	}
	const candidates: Array<SoundRow> = [];
	for (const row of rows) {
		if (candidates.size() < limit * 2) {
			candidates.push(row);
		}
	}
	return { items: loadable(candidates, limit) };
}
