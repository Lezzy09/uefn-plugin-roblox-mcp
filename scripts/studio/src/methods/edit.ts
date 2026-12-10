import {
	expectOptionalString,
	expectString,
	expectStringArray,
	fail,
	getContext,
	isArray,
	isRecord,
} from "../context";
import { InstancePath, instanceToPath, isServiceOrDataModel, resolvePath } from "../paths";
import { readProperty, writeProperty } from "../properties";
import { decodeValue, isInstanceRefValue } from "../values";

const ChangeHistoryService = game.GetService("ChangeHistoryService");

interface DeferredInstanceRef {
	instance: Instance;
	propName: string;
	rawValue: unknown;
}

interface OpResult {
	op: string;
	path: InstancePath;
}

function applyAttributes(instance: Instance, rawAttrs: unknown, label: string): void {
	if (rawAttrs === undefined) {
		return;
	}
	if (!isRecord(rawAttrs)) {
		fail(`Expected "${label}" to be an object mapping attribute names to values.`);
	}
	for (const [attrName, rawVal] of pairs(rawAttrs)) {
		const decoded = decodeValue(rawVal);
		const [ok, err] = pcall(() => instance.SetAttribute(attrName, decoded as AttributeValue | undefined));
		if (!ok) {
			fail(`Failed to set attribute "${attrName}" on ${instance.ClassName} "${instance.Name}": ${tostring(err)}`);
		}
	}
}

function applyTags(instance: Instance, rawTags: unknown, fieldName: string, remove: boolean): void {
	if (rawTags === undefined) {
		return;
	}
	const tags = expectStringArray(rawTags, fieldName);
	for (const tag of tags) {
		const [ok, err] = pcall(() => {
			if (remove) {
				instance.RemoveTag(tag);
			} else {
				instance.AddTag(tag);
			}
		});
		if (!ok) {
			const action = remove ? "remove" : "add";
			fail(`Failed to ${action} tag "${tag}" on ${instance.ClassName} "${instance.Name}": ${tostring(err)}`);
		}
	}
}

function buildCreatedNode(
	spec: Record<string, unknown>,
	deferredRefs: Array<DeferredInstanceRef>,
): Instance {
	const className = expectString(spec["class"], "class");
	const [okNew, instOrErr] = pcall(() => new Instance(className as keyof CreatableInstances));
	if (!okNew) {
		fail(`Cannot create Instance of class "${className}": ${tostring(instOrErr)}`);
	}
	const inst = instOrErr;

	const explicitName = expectOptionalString(spec["name"], "name");
	if (explicitName !== undefined) {
		inst.Name = explicitName;
	}

	const rawProps = spec["properties"];
	if (rawProps !== undefined) {
		if (!isRecord(rawProps)) {
			fail(`Expected "properties" on create "${className}" to be an object.`);
		}
		for (const [propName, rawVal] of pairs(rawProps)) {
			if (propName === "Parent") {
				fail(`Do not set "Parent" inside create properties; use the "parent" field instead.`);
			}
			if (isInstanceRefValue(rawVal)) {
				deferredRefs.push({ instance: inst, propName, rawValue: rawVal });
				continue;
			}
			const [okRead, existingVal] = readProperty(inst, propName);
			const decoded = decodeValue(rawVal, okRead ? existingVal : undefined);
			const [okWrite, writeErr] = writeProperty(inst, propName, decoded);
			if (!okWrite) {
				fail(`Failed to set property "${propName}" on ${className} "${inst.Name}": ${tostring(writeErr)}`);
			}
		}
	}

	// Accept top-level Source on scripts if provided outside properties.
	const topSource = spec["Source"];
	if (topSource !== undefined) {
		if (!typeIs(topSource, "string")) {
			fail(`Expected "Source" on create "${className}" to be a string.`);
		}
		const [okSrc, srcErr] = writeProperty(inst, "Source", topSource);
		if (!okSrc) {
			fail(`Failed to set Source on ${className} "${inst.Name}": ${tostring(srcErr)}`);
		}
	}

	applyAttributes(inst, spec["attributes"], "attributes");
	applyTags(inst, spec["tags"], "tags", false);

	const rawChildren = spec["children"];
	if (rawChildren !== undefined) {
		if (!isArray(rawChildren)) {
			fail(`Expected "children" on create "${className}" to be an array.`);
		}
		for (let i = 0; i < rawChildren.size(); i++) {
			const childSpec = rawChildren[i];
			if (!isRecord(childSpec)) {
				fail(`Expected children[${i}] on create "${className}" to be an object.`);
			}
			const childInst = buildCreatedNode(childSpec, deferredRefs);
			const [okParent, parentErr] = pcall(() => {
				childInst.Parent = inst;
			});
			if (!okParent) {
				fail(`Failed to parent child "${childInst.Name}" under "${inst.Name}": ${tostring(parentErr)}`);
			}
		}
	}

	return inst;
}

function applyCreate(spec: Record<string, unknown>): OpResult {
	const parent = resolvePath(spec["parent"], "parent");
	if (parent === game) {
		fail(`Cannot create instances directly under DataModel; specify a service such as Workspace or ReplicatedStorage.`);
	}

	const deferredRefs: Array<DeferredInstanceRef> = [];
	const rootInst = buildCreatedNode(spec, deferredRefs);

	const [okParent, parentErr] = pcall(() => {
		rootInst.Parent = parent;
	});
	if (!okParent) {
		fail(`Failed to parent created ${rootInst.ClassName} "${rootInst.Name}": ${tostring(parentErr)}`);
	}

	// Resolve Instance references only after the full subtree exists in the DataModel.
	for (const ref of deferredRefs) {
		const decoded = decodeValue(ref.rawValue);
		const [okWrite, writeErr] = writeProperty(ref.instance, ref.propName, decoded);
		if (!okWrite) {
			fail(
				`Failed to set Instance property "${ref.propName}" on ${ref.instance.ClassName} "${ref.instance.Name}": ${tostring(writeErr)}`,
			);
		}
	}

	return { op: "create", path: instanceToPath(rootInst) };
}

function applySet(spec: Record<string, unknown>): OpResult {
	const target = resolvePath(spec["path"], "path");

	const rawProps = spec["properties"];
	if (rawProps !== undefined) {
		if (!isRecord(rawProps)) {
			fail(`Expected "properties" to be an object.`);
		}
		for (const [propName, rawVal] of pairs(rawProps)) {
			if (propName === "Source") {
				// Studio does not record Source, so a failed batch could not put it back.
				fail(`Change the code of "${target.Name}" with script_write (roblox_studio_script_edit), not edit.`);
			}
			if (propName === "Parent" && isServiceOrDataModel(target)) {
				fail(`Cannot change Parent of service or DataModel "${target.Name}".`);
			}
			const [okRead, existingVal] = readProperty(target, propName);
			const decoded = decodeValue(rawVal, okRead ? existingVal : undefined);
			const [okWrite, writeErr] = writeProperty(target, propName, decoded);
			if (!okWrite) {
				fail(`Failed to set property "${propName}" on ${target.ClassName} "${target.Name}": ${tostring(writeErr)}`);
			}
		}
	}

	applyAttributes(target, spec["attributes"], "attributes");
	applyTags(target, spec["tags_add"], "tags_add", false);
	applyTags(target, spec["tags_remove"], "tags_remove", true);

	return { op: "set", path: instanceToPath(target) };
}

function applyMove(spec: Record<string, unknown>): OpResult {
	const target = resolvePath(spec["path"], "path");
	if (isServiceOrDataModel(target)) {
		fail(`Cannot move service or DataModel "${target.Name}".`);
	}
	const newParent = resolvePath(spec["parent"], "parent");
	if (newParent === game) {
		fail(`Cannot move "${target.Name}" directly under DataModel; choose a service.`);
	}
	if (newParent === target || newParent.IsDescendantOf(target)) {
		fail(`Cannot move "${target.Name}" into itself or one of its descendants.`);
	}
	const [ok, err] = pcall(() => {
		target.Parent = newParent;
	});
	if (!ok) {
		fail(`Failed to move "${target.Name}": ${tostring(err)}`);
	}
	return { op: "move", path: instanceToPath(target) };
}

function applyClone(spec: Record<string, unknown>): OpResult {
	const target = resolvePath(spec["path"], "path");
	if (isServiceOrDataModel(target)) {
		fail(`Cannot clone service or DataModel "${target.Name}".`);
	}
	const newParent = resolvePath(spec["parent"], "parent");
	if (newParent === game) {
		fail(`Cannot clone "${target.Name}" directly under DataModel; choose a service.`);
	}
	const newName = expectOptionalString(spec["name"], "name");

	const [okClone, copy] = pcall(() => target.Clone());
	if (!okClone || copy === undefined) {
		fail(`Failed to clone "${target.Name}" (check that Archivable is true).`);
	}
	if (newName !== undefined) {
		copy.Name = newName;
	}
	const [okParent, parentErr] = pcall(() => {
		copy.Parent = newParent;
	});
	if (!okParent) {
		fail(`Failed to parent clone of "${target.Name}": ${tostring(parentErr)}`);
	}
	return { op: "clone", path: instanceToPath(copy) };
}

function applyDelete(spec: Record<string, unknown>, inEdit: boolean): OpResult {
	const target = resolvePath(spec["path"], "path");
	if (isServiceOrDataModel(target)) {
		fail(`Cannot delete service or DataModel "${target.Name}".`);
	}
	const deletedPath = instanceToPath(target);

	const [ok, err] = pcall(() => {
		if (inEdit) {
			// Clear Parent instead of Destroy so ChangeHistoryService undo can restore it.
			target.Parent = undefined;
		} else {
			target.Destroy();
		}
	});
	if (!ok) {
		fail(`Failed to delete "${target.Name}": ${tostring(err)}`);
	}
	return { op: "delete", path: deletedPath };
}

function applyOperation(rawOp: unknown, inEdit: boolean): OpResult {
	if (!isRecord(rawOp)) {
		fail(`Expected operation to be an object with an "op" field.`);
	}
	const op = rawOp["op"];
	if (!typeIs(op, "string")) {
		fail(`Missing or invalid "op" field; expected one of: create, set, move, clone, delete.`);
	}
	if (op === "create") {
		return applyCreate(rawOp);
	}
	if (op === "set") {
		return applySet(rawOp);
	}
	if (op === "move") {
		return applyMove(rawOp);
	}
	if (op === "clone") {
		return applyClone(rawOp);
	}
	if (op === "delete") {
		return applyDelete(rawOp, inEdit);
	}
	fail(`Unknown edit operation "${op}". Expected one of: create, set, move, clone, delete.`);
}

export function handleEdit(params: Record<string, unknown>): unknown {
	const rawLabel = expectOptionalString(params["label"], "label");
	const label = rawLabel !== undefined && rawLabel !== "" ? rawLabel : "Ducky edit";

	const rawOperations = params["operations"];
	if (!isArray(rawOperations)) {
		fail(`Expected "operations" to be an array of edit operations.`);
	}

	const inEdit = getContext() === "edit";
	let recording: string | undefined;
	if (inEdit) {
		recording = ChangeHistoryService.TryBeginRecording("DuckyEdit", label);
		if (recording === undefined) {
			fail("Studio is busy with another change; try again");
		}
	}

	const results: Array<OpResult> = [];
	for (let i = 0; i < rawOperations.size(); i++) {
		const rawOp = rawOperations[i];
		const [ok, resOrErr] = pcall(() => applyOperation(rawOp, inEdit));
		if (!ok) {
			const opName = isRecord(rawOp) && typeIs(rawOp["op"], "string") ? rawOp["op"] : "unknown";
			if (recording !== undefined) {
				pcall(() => ChangeHistoryService.FinishRecording(recording, Enum.FinishRecordingOperation.Cancel));
				fail(`Operation ${i} (${opName}) failed: ${tostring(resOrErr)}. Recording cancelled; no changes kept.`);
			}
			fail(
				`Operation ${i} (${opName}) failed: ${tostring(resOrErr)}. Outside edit context there is no recording, so ${i} earlier operation(s) were kept.`,
			);
		}
		results.push(resOrErr);
	}

	if (recording !== undefined) {
		const finishOp =
			results.size() > 0 ? Enum.FinishRecordingOperation.Commit : Enum.FinishRecordingOperation.Cancel;
		ChangeHistoryService.FinishRecording(recording, finishOp);
	}

	return {
		applied: results.size(),
		results,
	};
}
