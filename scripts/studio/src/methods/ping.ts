import { getPlaceInfo } from "../context";

export function handlePing(_params: Record<string, unknown>): unknown {
	return getPlaceInfo();
}
