import { handleConsole } from "./console";
import { handleEdit } from "./edit";
import { handleInspect } from "./inspect";
import { handlePing } from "./ping";
import { handlePlayStart, handlePlayStop } from "./play";
import { createRunHandler } from "./run";
import { handleScriptRead, handleScriptWrite } from "./scripts";
import { handleSelection } from "./selection";
import { handleSounds } from "./sounds";
import { handleSync } from "./sync";
import { handleTree } from "./tree";

export type MethodHandler = (params: Record<string, unknown>) => unknown;

export function createMethodRegistry(pluginRef: Plugin): Record<string, MethodHandler> {
	return {
		ping: handlePing,
		tree: handleTree,
		inspect: handleInspect,
		selection: handleSelection,
		script_read: handleScriptRead,
		script_write: handleScriptWrite,
		edit: handleEdit,
		run: createRunHandler(pluginRef),
		console: handleConsole,
		play_start: handlePlayStart,
		play_stop: handlePlayStop,
		sync: handleSync,
		sounds: handleSounds,
	};
}
