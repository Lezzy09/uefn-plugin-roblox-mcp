import { fail, isArray, isRecord } from "./context";

export interface IndexedSegment {
	name: string;
	index: number;
}

export type PathSegment = string | IndexedSegment;
export type InstancePath = Array<PathSegment>;

export const ROOT_SERVICES: ReadonlyArray<string> = [
	"Workspace",
	"Players",
	"Lighting",
	"MaterialService",
	"ReplicatedFirst",
	"ReplicatedStorage",
	"ServerScriptService",
	"ServerStorage",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Teams",
	"SoundService",
	"TextChatService",
];

const MAX_CHILDREN_IN_ERROR = 20;

export function safeGetName(instance: Instance): string | undefined {
	const [ok, name] = pcall(() => instance.Name);
	if (ok && typeIs(name, "string")) {
		return name;
	}
	return undefined;
}

export function safeGetClassName(instance: Instance): string | undefined {
	const [ok, className] = pcall(() => instance.ClassName);
	if (ok && typeIs(className, "string")) {
		return className;
	}
	return undefined;
}

export function safeGetParent(instance: Instance): LuaTuple<[boolean, Instance | undefined]> {
	const [ok, parent] = pcall(() => instance.Parent);
	if (!ok) {
		return $tuple(false, undefined);
	}
	return $tuple(true, parent);
}

/**
 * Returns accessible children in GetChildren() order, skipping instances that throw on access.
 * At the DataModel root, lists only the curated studio services.
 */
export function getSafeChildren(parent: Instance): Array<Instance> {
	const result: Array<Instance> = [];
	if (parent === game) {
		for (const serviceName of ROOT_SERVICES) {
			const [ok, svc] = pcall(() => game.FindService(serviceName as keyof Services));
			if (ok && svc !== undefined && safeGetName(svc) !== undefined && safeGetClassName(svc) !== undefined) {
				result.push(svc);
			}
		}
		return result;
	}
	const [ok, rawChildren] = pcall(() => parent.GetChildren());
	if (!ok) {
		return result;
	}
	for (const child of rawChildren) {
		if (safeGetName(child) !== undefined && safeGetClassName(child) !== undefined) {
			result.push(child);
		}
	}
	return result;
}

/** Returns all accessible direct children of any instance, including non-curated DataModel children. */
function getRawAccessibleChildren(parent: Instance): Array<Instance> {
	const result: Array<Instance> = [];
	const [ok, rawChildren] = pcall(() => parent.GetChildren());
	if (!ok) {
		return result;
	}
	for (const child of rawChildren) {
		if (safeGetName(child) !== undefined) {
			result.push(child);
		}
	}
	return result;
}

export function isServiceOrDataModel(instance: Instance): boolean {
	if (instance === game) {
		return true;
	}
	const [okParent, parent] = safeGetParent(instance);
	if (okParent && parent === game) {
		return true;
	}
	const className = safeGetClassName(instance);
	if (className !== undefined) {
		const [okSvc, svc] = pcall(() => game.FindService(className as keyof Services));
		if (okSvc && svc === instance) {
			return true;
		}
	}
	return false;
}

export function parsePath(raw: unknown, fieldName = "path"): InstancePath {
	if (!isArray(raw)) {
		fail(`Expected "${fieldName}" to be an array of path segments.`);
	}
	const segments: InstancePath = [];
	for (let i = 0; i < raw.size(); i++) {
		const seg = raw[i];
		if (typeIs(seg, "string")) {
			segments.push(seg);
		} else if (isRecord(seg)) {
			const name = seg["name"];
			const index = seg["index"];
			if (!typeIs(name, "string")) {
				fail(`Invalid segment at ${fieldName}[${i}]: "name" must be a string.`);
			}
			if (
				!typeIs(index, "number") ||
				index !== index ||
				math.floor(index) !== index ||
				index < 1
			) {
				fail(`Invalid segment at ${fieldName}[${i}]: "index" must be an integer >= 1.`);
			}
			segments.push({ name, index });
		} else {
			fail(
				`Invalid segment at ${fieldName}[${i}]: expected string or {"name": string, "index": integer >= 1}.`,
			);
		}
	}
	return segments;
}

function formatLocation(segments: Array<string>): string {
	if (segments.size() === 0) {
		return "DataModel";
	}
	return segments.join(".");
}

function formatChildList(parent: Instance): string {
	const children = parent === game ? getSafeChildren(game) : getRawAccessibleChildren(parent);
	if (children.size() === 0) {
		return "(none)";
	}
	const names: Array<string> = [];
	const limit = math.min(children.size(), MAX_CHILDREN_IN_ERROR);
	for (let i = 0; i < limit; i++) {
		const name = safeGetName(children[i]);
		if (name !== undefined) {
			names.push(name);
		}
	}
	const suffix = children.size() > MAX_CHILDREN_IN_ERROR ? `, ... (${children.size()} total)` : "";
	return names.join(", ") + suffix;
}

export function resolvePath(raw: unknown, fieldName = "path"): Instance {
	const segments = parsePath(raw, fieldName);
	let current: Instance = game;
	const visitedNames: Array<string> = [];

	for (const seg of segments) {
		const targetName = typeIs(seg, "string") ? seg : seg.name;
		const targetIndex = typeIs(seg, "string") ? undefined : seg.index;

		const children = getRawAccessibleChildren(current);
		const matches: Array<Instance> = [];
		for (const child of children) {
			if (safeGetName(child) === targetName) {
				matches.push(child);
			}
		}

		// At DataModel root, fall back to FindService in case a service wasn't enumerated by GetChildren.
		if (matches.size() === 0 && current === game) {
			const [okSvc, svc] = pcall(() => game.FindService(targetName as keyof Services));
			if (okSvc && svc !== undefined) {
				matches.push(svc);
			}
		}

		if (matches.size() === 0) {
			fail(
				`No child "${targetName}" in ${formatLocation(visitedNames)}. Children: ${formatChildList(current)}`,
			);
		}

		if (targetIndex !== undefined) {
			if (targetIndex > matches.size()) {
				fail(
					`Index ${targetIndex} out of range for "${targetName}" in ${formatLocation(visitedNames)} (found ${matches.size()}). Use an index from 1 to ${matches.size()}.`,
				);
			}
			current = matches[targetIndex - 1];
			visitedNames.push(`${targetName}[${targetIndex}]`);
		} else {
			if (matches.size() > 1) {
				fail(
					`Ambiguous child "${targetName}" in ${formatLocation(visitedNames)}: found ${matches.size()} siblings with that name. Use {"name":"${targetName}","index":1}..${matches.size()}.`,
				);
			}
			current = matches[0];
			visitedNames.push(targetName);
		}
	}

	return current;
}

/** Computes path segments for a list of sibling children in O(n), using indices only for duplicate names. */
export function buildChildSegments(children: Array<Instance>): Array<PathSegment> {
	const totals = new Map<string, number>();
	const names: Array<string> = [];
	for (const child of children) {
		const name = safeGetName(child) ?? "";
		names.push(name);
		totals.set(name, (totals.get(name) ?? 0) + 1);
	}

	const seen = new Map<string, number>();
	const segments: Array<PathSegment> = [];
	for (const name of names) {
		const count = totals.get(name) ?? 1;
		if (count > 1) {
			const idx = (seen.get(name) ?? 0) + 1;
			seen.set(name, idx);
			segments.push({ name, index: idx });
		} else {
			segments.push(name);
		}
	}
	return segments;
}

export function tryInstanceToPath(instance: Instance): InstancePath | undefined {
	if (instance === game) {
		return [];
	}

	const chain: Array<Instance> = [];
	let cur: Instance | undefined = instance;
	while (cur !== undefined && cur !== game) {
		chain.push(cur);
		const [okParent, parent] = safeGetParent(cur);
		if (!okParent) {
			return undefined;
		}
		cur = parent;
	}
	if (cur !== game) {
		return undefined;
	}

	const path: InstancePath = [];
	for (let i = chain.size() - 1; i >= 0; i--) {
		const node = chain[i];
		const nodeName = safeGetName(node);
		if (nodeName === undefined) {
			return undefined;
		}
		const [okParent, parent] = safeGetParent(node);
		if (!okParent || parent === undefined) {
			return undefined;
		}

		const siblings = getRawAccessibleChildren(parent);
		let totalSame = 0;
		let rank = 0;
		for (const sib of siblings) {
			if (safeGetName(sib) === nodeName) {
				totalSame += 1;
				if (sib === node) {
					rank = totalSame;
				}
			}
		}

		if (totalSame > 1 && rank >= 1) {
			path.push({ name: nodeName, index: rank });
		} else {
			path.push(nodeName);
		}
	}

	return path;
}

export function instanceToPath(instance: Instance): InstancePath {
	const path = tryInstanceToPath(instance);
	if (path === undefined) {
		fail(`Instance "${tostring(instance)}" is not inside the DataModel.`);
	}
	return path;
}
