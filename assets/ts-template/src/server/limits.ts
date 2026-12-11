import { Players } from "@rbxts/services";

export type RateLimitKey = "buyUpgrade" | "saveSettings" | "getState" | "useAbility" | "setGuard";

interface BucketConfig {
	readonly capacity: number;
	readonly refillPerSecond: number;
}

interface BucketState {
	tokens: number;
	lastRefill: number;
}

const BUCKET_CONFIGS: Record<RateLimitKey, BucketConfig> = {
	buyUpgrade: { capacity: 6, refillPerSecond: 3 },
	saveSettings: { capacity: 8, refillPerSecond: 4 },
	getState: { capacity: 6, refillPerSecond: 2 },
	// The punch combo is ~3 casts a second: room for a full combo and a special on top.
	useAbility: { capacity: 8, refillPerSecond: 4 },
	setGuard: { capacity: 10, refillPerSecond: 6 },
};

const playerBuckets = new Map<Player, Map<RateLimitKey, BucketState>>();

export function allow(player: Player, key: RateLimitKey): boolean {
	if (!player.IsDescendantOf(Players)) {
		return false;
	}

	const config = BUCKET_CONFIGS[key];
	const now = os.clock();

	let buckets = playerBuckets.get(player);
	if (buckets === undefined) {
		buckets = new Map<RateLimitKey, BucketState>();
		playerBuckets.set(player, buckets);
	}

	let bucket = buckets.get(key);
	if (bucket === undefined) {
		bucket = { tokens: config.capacity, lastRefill: now };
		buckets.set(key, bucket);
	} else {
		const elapsed = math.max(0, now - bucket.lastRefill);
		bucket.tokens = math.min(config.capacity, bucket.tokens + elapsed * config.refillPerSecond);
		bucket.lastRefill = now;
	}

	if (bucket.tokens < 1) {
		return false;
	}

	bucket.tokens -= 1;
	return true;
}

export function clearPlayer(player: Player): void {
	playerBuckets.delete(player);
}

export function start(): void {
	Players.PlayerRemoving.Connect(clearPlayer);
}
