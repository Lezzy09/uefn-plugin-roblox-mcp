import { expectString, fail, getContext, isArray, isRecord } from "../context";
import { resolvePath } from "../paths";

const ChangeHistoryService = game.GetService("ChangeHistoryService");

const OWNER = "DuckyProject";
const CLASSES = new Set<string>(["Folder", "ModuleScript", "Script", "LocalScript"]);

interface Counts {
	created: number;
	updated: number;
	removed: number;
	unchanged: number;
}

type ScriptLike = Instance & { Source: string };

function classOf(node: Record<string, unknown>, where: string): string {
	const className = expectString(node["c"], `${where}.c`);
	if (!CLASSES.has(className)) {
		fail(`Sync does not make ${className} (${where}).`);
	}
	return className;
}

/** Make `current` (or a new instance) match `node`. The caller parents a new one. */
function apply(node: Record<string, unknown>, name: string, current: Instance | undefined, counts: Counts): Instance {
	const className = classOf(node, name);
	let target = current;
	if (target === undefined || target.ClassName !== className) {
		target = new Instance(className as keyof CreatableInstances);
		target.Name = name;
		counts.created += 1;
	}
	const source = node["s"];
	if (typeIs(source, "string") && className !== "Folder") {
		const holder = target as ScriptLike;
		if (holder.Source !== source) {
			holder.Source = source;
			if (target === current) {
				counts.updated += 1;
			}
		} else if (target === current) {
			counts.unchanged += 1;
		}
	}

	const wanted = node["k"] !== undefined && isRecord(node["k"]) ? node["k"] : {};
	const kept = new Set<string>();
	for (const child of target.GetChildren()) {
		const spec = wanted[child.Name];
		if (spec === undefined || kept.has(child.Name) || !isRecord(spec) || spec["c"] !== child.ClassName) {
			child.Parent = undefined;
			counts.removed += 1;
		} else {
			kept.add(child.Name);
			apply(spec, child.Name, child, counts);
		}
	}
	for (const [childName, spec] of pairs(wanted)) {
		if (!kept.has(childName)) {
			if (!isRecord(spec)) {
				fail(`Bad sync node "${childName}".`);
			}
			apply(spec, childName, undefined, counts).Parent = target;
		}
	}
	return target;
}

interface Root {
	parent: Instance;
	name: string;
	node: Record<string, unknown>;
	current: Instance | undefined;
}

/** Check every root before changing anything. */
function readRoot(raw: unknown, project: string): Root {
	if (!isRecord(raw) || !isArray(raw["path"]) || !isRecord(raw["node"]) || raw["path"].size() < 2) {
		fail("Each sync root needs a path below a service, and a node.");
	}
	const path = raw["path"];
	const name = expectString(path[path.size() - 1], "root name");
	const parentPath: Array<string> = [];
	for (let i = 0; i < path.size() - 1; i++) {
		parentPath.push(expectString(path[i], "root path"));
	}
	const parent = resolvePath(parentPath, "root");
	const current = parent.FindFirstChild(name);
	if (current !== undefined) {
		const owner = current.GetAttribute(OWNER);
		if (owner === undefined) {
			fail(
				`${parent.GetFullName()}.${name} was not made by Ducky, so it is not replaced. Rename or delete it, then build again.`,
			);
		}
		if (owner !== project) {
			fail(
				`This place holds the project "${tostring(owner)}". Open the place of "${project}", or delete ${parent.GetFullName()}.${name} first.`,
			);
		}
	}
	return { parent, name, node: raw["node"], current };
}

export function handleSync(params: Record<string, unknown>): unknown {
	if (getContext() !== "edit") {
		fail("The build goes into the edit session. Stop the playtest first.");
	}
	const project = expectString(params["project"], "project");
	const rawRoots = params["roots"];
	if (!isArray(rawRoots)) {
		fail(`Expected "roots" to be an array.`);
	}
	const roots: Array<Root> = [];
	for (let i = 0; i < rawRoots.size(); i++) {
		roots.push(readRoot(rawRoots[i], project));
	}

	const recording = ChangeHistoryService.TryBeginRecording("DuckySync", `Build ${project}`);
	if (recording === undefined) {
		fail("Studio is busy with another change; try again");
	}
	const counts: Counts = { created: 0, updated: 0, removed: 0, unchanged: 0 };
	const [ok, err] = pcall(() => {
		for (const root of roots) {
			const made = apply(root.node, root.name, root.current, counts);
			made.SetAttribute(OWNER, project);
			if (made !== root.current) {
				if (root.current !== undefined) {
					root.current.Parent = undefined;
				}
				made.Parent = root.parent;
			}
		}
	});
	ChangeHistoryService.FinishRecording(recording, Enum.FinishRecordingOperation.Commit);
	if (!ok) {
		fail(`The build was only partly sent: ${tostring(err)}. Build again.`);
	}
	return counts;
}
