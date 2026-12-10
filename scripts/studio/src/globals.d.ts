/// <reference types="@rbxts/types/plugin" />

type LoadedChunk = (...args: Array<unknown>) => LuaTuple<Array<unknown>>;

declare function loadstring(chunk: string, chunkname?: string): LuaTuple<[LoadedChunk | undefined, string | undefined]>;
declare function setfenv(f: Callback | number, env: Record<string, unknown>): Callback | undefined;
declare function getfenv(fn: Callback): Record<string, unknown>;

interface PackedTuple {
	n: number;
	[index: number]: unknown;
}

declare namespace table {
	function pack(...args: Array<unknown>): PackedTuple;
	function unpack(list: { [index: number]: unknown }, i?: number, j?: number): LuaTuple<Array<unknown>>;
}
