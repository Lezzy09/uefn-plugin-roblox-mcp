import { fail, isArray } from "../context";
import { InstancePath, resolvePath, safeGetClassName, safeGetName, tryInstanceToPath } from "../paths";

const Selection = game.GetService("Selection");

interface SelectionItem {
	path: InstancePath;
	name: string;
	class: string;
}

export function handleSelection(params: Record<string, unknown>): unknown {
	const rawPaths = params["paths"];
	if (rawPaths !== undefined) {
		if (!isArray(rawPaths)) {
			fail(`Expected "paths" to be an array of instance paths.`);
		}
		const targets: Array<Instance> = [];
		for (let i = 0; i < rawPaths.size(); i++) {
			targets.push(resolvePath(rawPaths[i], `paths[${i}]`));
		}
		Selection.Set(targets);
	}

	const selected = Selection.Get();
	const items: Array<SelectionItem> = [];
	for (const inst of selected) {
		const path = tryInstanceToPath(inst);
		const name = safeGetName(inst);
		const cls = safeGetClassName(inst);
		if (path !== undefined && name !== undefined && cls !== undefined) {
			items.push({ path, name, class: cls });
		}
	}

	return { items };
}
