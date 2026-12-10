import { expectOptionalInteger, expectOptionalString } from "../context";
import {
	buildChildSegments,
	getSafeChildren,
	InstancePath,
	instanceToPath,
	resolvePath,
	safeGetClassName,
	safeGetName,
} from "../paths";

interface TreeItem {
	path: InstancePath;
	name: string;
	class: string;
	children: number;
}

interface QueueNode {
	instance: Instance;
	path: InstancePath;
	depth: number;
}

function matchesFilters(
	instance: Instance,
	nodeName: string,
	className: string | undefined,
	lowerNeedle: string | undefined,
): boolean {
	if (className !== undefined) {
		const [ok, isA] = pcall(() => instance.IsA(className as keyof Instances));
		if (!ok || !isA) {
			return false;
		}
	}
	if (lowerNeedle !== undefined) {
		const [found] = string.find(string.lower(nodeName), lowerNeedle, 1, true);
		if (found === undefined) {
			return false;
		}
	}
	return true;
}

export function handleTree(params: Record<string, unknown>): unknown {
	const rawPath = params["path"] !== undefined ? params["path"] : [];
	const root = resolvePath(rawPath, "path");
	const rootPath: InstancePath = instanceToPath(root);

	const depth = expectOptionalInteger(params["depth"], "depth", 2, 0, 10);
	const limit = expectOptionalInteger(params["limit"], "limit", 200, 1, 1000);
	const rawClassName = expectOptionalString(params["class_name"], "class_name");
	const rawNameContains = expectOptionalString(params["name_contains"], "name_contains");

	const className = rawClassName !== undefined && rawClassName !== "" ? rawClassName : undefined;
	const lowerNeedle =
		rawNameContains !== undefined && rawNameContains !== "" ? string.lower(rawNameContains) : undefined;
	const hasFilter = className !== undefined || lowerNeedle !== undefined;

	const items: Array<TreeItem> = [];
	let truncated = false;

	if (depth === 0) {
		if (root !== game) {
			const name = safeGetName(root);
			const cls = safeGetClassName(root);
			if (name !== undefined && cls !== undefined && matchesFilters(root, name, className, lowerNeedle)) {
				items.push({
					path: rootPath,
					name,
					class: cls,
					children: getSafeChildren(root).size(),
				});
			}
		}
		return { items, truncated };
	}

	const queue: Array<QueueNode> = [];
	const rootChildren = getSafeChildren(root);
	const rootChildSegments = buildChildSegments(rootChildren);
	for (let i = 0; i < rootChildren.size(); i++) {
		const childPath: InstancePath = [];
		for (const seg of rootPath) {
			childPath.push(seg);
		}
		childPath.push(rootChildSegments[i]);
		queue.push({ instance: rootChildren[i], path: childPath, depth: 1 });
	}

	let qHead = 0;
	while (qHead < queue.size()) {
		const node = queue[qHead];
		qHead += 1;

		const name = safeGetName(node.instance);
		const cls = safeGetClassName(node.instance);
		if (name === undefined || cls === undefined) {
			continue;
		}

		const children = getSafeChildren(node.instance);
		const isMatch = matchesFilters(node.instance, name, className, lowerNeedle);

		if (isMatch) {
			if (items.size() >= limit) {
				truncated = true;
				break;
			}
			items.push({
				path: node.path,
				name,
				class: cls,
				children: children.size(),
			});
			if (!hasFilter && items.size() >= limit) {
				if (qHead < queue.size() || (node.depth < depth && children.size() > 0)) {
					truncated = true;
				}
				break;
			}
		}

		if (node.depth < depth && children.size() > 0) {
			const segments = buildChildSegments(children);
			for (let i = 0; i < children.size(); i++) {
				const childPath: InstancePath = [];
				for (const seg of node.path) {
					childPath.push(seg);
				}
				childPath.push(segments[i]);
				queue.push({ instance: children[i], path: childPath, depth: node.depth + 1 });
			}
		}
	}

	return { items, truncated };
}
