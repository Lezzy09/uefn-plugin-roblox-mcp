/** Filled in by backend/studio_install.py when the plugin is installed on a PC. */
export const PORT = "__DUCKY_PORT__";
export const TOKEN = "__DUCKY_TOKEN__";

export const PROTOCOL = 1;
export const PLUGIN_VERSION = "0.1.0";

export function getPort(): number | undefined {
	const parsed = tonumber(PORT);
	if (parsed === undefined || parsed !== parsed || math.floor(parsed) !== parsed || parsed < 1 || parsed > 65535) {
		return undefined;
	}
	return parsed;
}
