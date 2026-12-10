/// <reference types="@rbxts/types/plugin" />
import { getPort, TOKEN } from "./config";
import { StudioLink } from "./link";
import { createMethodRegistry } from "./methods";
import { startConsoleCapture } from "./methods/console";

const port = getPort();
if (port === undefined) {
	warn("Ducky Studio is not installed with a valid port; plugin is idle.");
} else {
	const consoleConn = startConsoleCapture();
	const methods = createMethodRegistry(plugin);
	const link = new StudioLink(port, TOKEN, methods);
	link.start();

	plugin.Unloading.Connect(() => {
		link.stop();
		pcall(() => consoleConn.Disconnect());
	});
}
