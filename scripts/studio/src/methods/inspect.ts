import { expectStringArray } from "../context";
import { getSafeChildren, instanceToPath, resolvePath, safeGetClassName, safeGetName } from "../paths";
import { getPropertyNamesForInstance, readProperty } from "../properties";
import { encodeValue } from "../values";

export function handleInspect(params: Record<string, unknown>): unknown {
	const target = resolvePath(params["path"], "path");
	const targetPath = instanceToPath(target);
	const targetName = safeGetName(target) ?? "";
	const targetClass = safeGetClassName(target) ?? "Instance";

	const requestedProps =
		params["properties"] !== undefined ? expectStringArray(params["properties"], "properties") : undefined;
	const propNames = requestedProps ?? getPropertyNamesForInstance(target);

	const properties: Record<string, unknown> = {};
	for (const propName of propNames) {
		const [ok, val] = readProperty(target, propName);
		if (ok) {
			properties[propName] = encodeValue(val);
		}
	}

	const attributes: Record<string, unknown> = {};
	const [okAttrs, rawAttrs] = pcall(() => target.GetAttributes());
	if (okAttrs) {
		for (const [k, v] of pairs(rawAttrs)) {
			attributes[k] = encodeValue(v);
		}
	}

	let tags: Array<string> = [];
	const [okTags, rawTags] = pcall(() => target.GetTags());
	if (okTags) {
		tags = rawTags;
	}

	return {
		path: targetPath,
		name: targetName,
		class: targetClass,
		properties,
		attributes,
		tags,
		children: getSafeChildren(target).size(),
	};
}
