import { expectOptionalInteger, expectOptionalString, fail } from "../context";

const LogService = game.GetService("LogService");

export type ConsoleLevel = "output" | "info" | "warning" | "error";

interface ConsoleEntry {
	seq: number;
	level: ConsoleLevel;
	text: string;
	time: number;
}

const RING_CAPACITY = 1000;
const VALID_LEVELS = new Set<string>(["output", "info", "warning", "error"]);

const ring: Array<ConsoleEntry> = [];
let head = 0;
let count = 0;
let nextSeq = 0;

function mapMessageType(messageType: Enum.MessageType): ConsoleLevel {
	if (messageType === Enum.MessageType.MessageInfo) {
		return "info";
	}
	if (messageType === Enum.MessageType.MessageWarning) {
		return "warning";
	}
	if (messageType === Enum.MessageType.MessageError) {
		return "error";
	}
	return "output";
}

function remember(message: string, messageType: Enum.MessageType, time: number): void {
	nextSeq += 1;
	const entry: ConsoleEntry = { seq: nextSeq, level: mapMessageType(messageType), text: message, time };
	if (count < RING_CAPACITY) {
		ring[count] = entry;
		count += 1;
	} else {
		ring[head] = entry;
		head = (head + 1) % RING_CAPACITY;
	}
}

export function startConsoleCapture(): RBXScriptConnection {
	// In a playtest the game's scripts start before plugins: their first lines, often the errors
	// that matter, are only in the history.
	for (const line of LogService.GetLogHistory() as Array<{
		message: string;
		messageType: Enum.MessageType;
		timestamp: number;
	}>) {
		remember(line.message, line.messageType, line.timestamp);
	}
	return LogService.MessageOut.Connect((message: string, messageType: Enum.MessageType) =>
		remember(message, messageType, DateTime.now().UnixTimestampMillis / 1000),
	);
}

export function handleConsole(params: Record<string, unknown>): unknown {
	const after = expectOptionalInteger(params["after"], "after", 0, 0, math.huge);
	const limit = expectOptionalInteger(params["limit"], "limit", 100, 1, 500);
	const rawLevel = expectOptionalString(params["level"], "level");
	const level = rawLevel !== undefined && rawLevel !== "" ? rawLevel : undefined;

	if (level !== undefined && !VALID_LEVELS.has(level)) {
		fail(`Invalid console level "${level}". Expected one of: output, info, warning, error.`);
	}

	const entries: Array<ConsoleEntry> = [];
	let hitLimit = false;
	for (let i = 0; i < count; i++) {
		const entry = ring[(head + i) % RING_CAPACITY];
		if (entry.seq <= after) {
			continue;
		}
		if (level !== undefined && entry.level !== level) {
			continue;
		}
		if (entries.size() >= limit) {
			hitLimit = true;
			break;
		}
		entries.push({
			seq: entry.seq,
			level: entry.level,
			text: entry.text,
			time: entry.time,
		});
	}

	const lastSeq = hitLimit && entries.size() > 0 ? entries[entries.size() - 1].seq : nextSeq;
	return {
		entries,
		last_seq: lastSeq,
	};
}
