import { expectOptionalString, expectString, fail, getContext } from "../context";
import { instanceToPath, isServiceOrDataModel, resolvePath } from "../paths";

const ScriptEditorService = game.GetService("ScriptEditorService");

function countLines(source: string): number {
	if (source === "") {
		return 0;
	}
	const [, newlines] = string.gsub(source, "\n", "");
	return newlines + 1;
}

function resolveScriptTarget(rawPath: unknown): LuaSourceContainer {
	const target = resolvePath(rawPath, "path");
	if (isServiceOrDataModel(target)) {
		fail(`Cannot target service or DataModel "${target.Name}" as a script.`);
	}
	if (!target.IsA("LuaSourceContainer")) {
		fail(
			`Instance "${target.Name}" is a ${target.ClassName}, not a script (Script, LocalScript, or ModuleScript).`,
		);
	}
	return target;
}

function readLiveSource(target: LuaSourceContainer): string {
	const [okEditor, editorSrc] = pcall(() => ScriptEditorService.GetEditorSource(target));
	if (okEditor && typeIs(editorSrc, "string")) {
		return editorSrc;
	}
	const [okProp, propSrc] = pcall(() => (target as unknown as Record<string, unknown>)["Source"]);
	if (okProp && typeIs(propSrc, "string")) {
		return propSrc;
	}
	fail(`Failed to read source of "${target.Name}": ${tostring(editorSrc)}`);
}

export function handleScriptRead(params: Record<string, unknown>): unknown {
	const target = resolveScriptTarget(params["path"]);
	const source = readLiveSource(target);
	return {
		path: instanceToPath(target),
		class: target.ClassName,
		source,
		lines: countLines(source),
	};
}

export function handleScriptWrite(params: Record<string, unknown>): unknown {
	const target = resolveScriptTarget(params["path"]);
	const newSource = expectString(params["source"], "source");
	const expectedSource = expectOptionalString(params["expected_source"], "expected_source");

	if (expectedSource !== undefined) {
		const current = readLiveSource(target);
		if (current !== expectedSource) {
			fail(
				`Source mismatch on "${target.Name}": expected_source differs from live script source. Re-read the script before writing.`,
			);
		}
	}

	const inEdit = getContext() === "edit";
	// No ChangeHistoryService recording: Studio never records Source, so it would be empty and the
	// person's Ctrl+Z would undo the change before this one. Ducky keeps the old text instead.
	let mismatch = false;
	const [okUpdate, updateErr] = pcall(() => {
		ScriptEditorService.UpdateSourceAsync(target, (oldSource: string) => {
			if (expectedSource !== undefined && oldSource !== expectedSource) {
				mismatch = true;
				return oldSource;
			}
			return newSource;
		});
	});

	if (mismatch) {
		fail(
			`Source mismatch on "${target.Name}": expected_source differs from live script source. Re-read the script before writing.`,
		);
	}

	if (!okUpdate) {
		if (!inEdit) {
			// Outside edit mode ScriptEditorService may not apply; fall back to assigning .Source directly.
			const [okFallback, fallbackErr] = pcall(() => {
				(target as unknown as Record<string, unknown>)["Source"] = newSource;
			});
			if (okFallback) {
				return {
					path: instanceToPath(target),
					lines: countLines(newSource),
				};
			}
			fail(`Failed to write script "${target.Name}": ${tostring(fallbackErr)}`);
		}
		fail(`Failed to update script "${target.Name}": ${tostring(updateErr)}`);
	}

	return {
		path: instanceToPath(target),
		lines: countLines(newSource),
	};
}
