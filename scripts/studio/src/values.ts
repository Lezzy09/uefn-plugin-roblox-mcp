import { fail, isArray, isRecord } from "./context";
import { resolvePath, tryInstanceToPath } from "./paths";

const HttpService = game.GetService("HttpService");

// Per-session sentinel with no Lua pattern magic characters so JSONEncode can emit JSON null.
const [nullHex] = string.gsub(HttpService.GenerateGUID(false), "%-", "");
const NULL_SENTINEL = `__DUCKY_NULL_${nullHex}__`;
const NULL_SENTINEL_QUOTED = `"${NULL_SENTINEL}"`;

const MAX_TABLE_DEPTH = 16;

type BrickColorName = BrickColorsByNumber[keyof BrickColorsByNumber];

export function encodeJson(payload: unknown): LuaTuple<[boolean, string]> {
	const [ok, raw] = pcall(() => HttpService.JSONEncode(payload));
	if (!ok) {
		return $tuple(false, tostring(raw));
	}
	const [withNulls] = string.gsub(raw, NULL_SENTINEL_QUOTED, "null");
	return $tuple(true, withNulls);
}

function encodeNumber(n: number): defined {
	if (n !== n) {
		return { t: "number", v: "nan" };
	}
	if (n === math.huge) {
		return { t: "number", v: "inf" };
	}
	if (n === -math.huge) {
		return { t: "number", v: "-inf" };
	}
	return n;
}

function encodeEnumItem(item: EnumItem): { t: "EnumItem"; v: string } {
	const full = tostring(item);
	const short =
		string.sub(full, 1, 5) === "Enum." ? string.sub(full, 6) : `${tostring(item.EnumType)}.${item.Name}`;
	return { t: "EnumItem", v: short };
}

export function encodeValue(value: unknown, depth = 0, seen?: Set<object>): defined {
	if (value === undefined) {
		return { t: "nil", v: NULL_SENTINEL };
	}
	if (typeIs(value, "boolean") || typeIs(value, "string")) {
		return value;
	}
	if (typeIs(value, "number")) {
		return encodeNumber(value);
	}
	if (typeIs(value, "Vector3")) {
		return { t: "Vector3", v: [encodeNumber(value.X), encodeNumber(value.Y), encodeNumber(value.Z)] };
	}
	if (typeIs(value, "Vector2")) {
		return { t: "Vector2", v: [encodeNumber(value.X), encodeNumber(value.Y)] };
	}
	if (typeIs(value, "CFrame")) {
		const [x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22] = value.GetComponents();
		return {
			t: "CFrame",
			v: [
				encodeNumber(x),
				encodeNumber(y),
				encodeNumber(z),
				encodeNumber(r00),
				encodeNumber(r01),
				encodeNumber(r02),
				encodeNumber(r10),
				encodeNumber(r11),
				encodeNumber(r12),
				encodeNumber(r20),
				encodeNumber(r21),
				encodeNumber(r22),
			],
		};
	}
	if (typeIs(value, "Color3")) {
		return { t: "Color3", v: [encodeNumber(value.R), encodeNumber(value.G), encodeNumber(value.B)] };
	}
	if (typeIs(value, "UDim")) {
		return { t: "UDim", v: [encodeNumber(value.Scale), encodeNumber(value.Offset)] };
	}
	if (typeIs(value, "UDim2")) {
		return {
			t: "UDim2",
			v: [
				encodeNumber(value.X.Scale),
				encodeNumber(value.X.Offset),
				encodeNumber(value.Y.Scale),
				encodeNumber(value.Y.Offset),
			],
		};
	}
	if (typeIs(value, "BrickColor")) {
		return { t: "BrickColor", v: value.Name };
	}
	if (typeIs(value, "EnumItem")) {
		return encodeEnumItem(value);
	}
	if (typeIs(value, "NumberRange")) {
		return { t: "NumberRange", v: [encodeNumber(value.Min), encodeNumber(value.Max)] };
	}
	if (typeIs(value, "Instance")) {
		const path = tryInstanceToPath(value);
		if (path !== undefined) {
			return { t: "Instance", v: path };
		}
		return { t: "DetachedInstance", v: tostring(value) };
	}
	if (typeIs(value, "table")) {
		const visited = seen ?? new Set<object>();
		const tblObj = value as object;
		if (depth >= MAX_TABLE_DEPTH || visited.has(tblObj)) {
			return { t: "table", v: tostring(value) };
		}
		visited.add(tblObj);
		if (isArray(value)) {
			const out: Array<defined> = [];
			for (let i = 0; i < value.size(); i++) {
				out.push(encodeValue(value[i], depth + 1, visited));
			}
			visited.delete(tblObj);
			return out;
		}
		if (isRecord(value)) {
			const out: Record<string, unknown> = {};
			for (const [k, v] of pairs(value)) {
				out[k] = encodeValue(v, depth + 1, visited);
			}
			visited.delete(tblObj);
			return out;
		}
		visited.delete(tblObj);
		return { t: "table", v: tostring(value) };
	}

	return { t: typeOf(value), v: tostring(value) };
}

export function isInstanceRefValue(raw: unknown): boolean {
	return isRecord(raw) && raw["t"] === "Instance";
}

function decodeNumberComponent(raw: unknown, label: string): number {
	if (typeIs(raw, "number")) {
		return raw;
	}
	if (isRecord(raw) && raw["t"] === "number") {
		const v = raw["v"];
		if (v === "nan") {
			return 0 / 0;
		}
		if (v === "inf") {
			return math.huge;
		}
		if (v === "-inf") {
			return -math.huge;
		}
		if (typeIs(v, "number")) {
			return v;
		}
	}
	fail(`Expected numeric value for ${label}, got ${typeOf(raw)}.`);
}

function decodeNumberTuple(raw: unknown, expectedLen: number, typeName: string): Array<number> {
	if (!isArray(raw) || raw.size() !== expectedLen) {
		fail(`Expected ${typeName} value to be an array of ${expectedLen} numbers.`);
	}
	const out: Array<number> = [];
	for (let i = 0; i < expectedLen; i++) {
		out.push(decodeNumberComponent(raw[i], `${typeName}[${i}]`));
	}
	return out;
}

function resolveEnumItemFromString(spec: string): EnumItem {
	const parts = string.split(spec, ".");
	let enumName: string | undefined;
	let itemName: string | undefined;
	if (parts.size() === 2) {
		enumName = parts[0];
		itemName = parts[1];
	} else if (parts.size() === 3 && parts[0] === "Enum") {
		enumName = parts[1];
		itemName = parts[2];
	} else {
		fail(`Invalid EnumItem "${spec}". Expected "EnumType.ItemName", e.g. "Material.Wood".`);
	}

	const [okEnum, enumObj] = pcall(() => (Enum as unknown as Record<string, Enum | undefined>)[enumName!]);
	if (!okEnum || enumObj === undefined) {
		fail(`Unknown Enum type "${enumName}" in "${spec}".`);
	}
	const [okItem, item] = pcall(() => enumObj.FromName(itemName!));
	if (!okItem || item === undefined) {
		fail(`Unknown item "${itemName}" in Enum.${enumName}.`);
	}
	return item;
}

function resolveEnumStringForExisting(raw: string, enumType: Enum): EnumItem {
	const [okDirect, direct] = pcall(() => enumType.FromName(raw));
	if (okDirect && direct !== undefined) {
		return direct;
	}
	if (string.find(raw, ".", 1, true)[0] !== undefined) {
		return resolveEnumItemFromString(raw);
	}
	fail(`"${raw}" is not a valid Enum.${tostring(enumType)} item.`);
}

export function decodeValue(raw: unknown, existingValue?: unknown): unknown {
	if (raw === undefined) {
		return undefined;
	}
	if (typeIs(raw, "boolean") || typeIs(raw, "number")) {
		return raw;
	}
	if (typeIs(raw, "string")) {
		if (typeIs(existingValue, "EnumItem")) {
			return resolveEnumStringForExisting(raw, existingValue.EnumType);
		}
		return raw;
	}
	if (!isRecord(raw)) {
		fail(`Unsupported property value of type ${typeOf(raw)}. Use JSON primitives or {"t":"<type>","v":...}.`);
	}

	const tag = raw["t"];
	if (!typeIs(tag, "string")) {
		fail(`Expected tagged value object with string field "t".`);
	}
	const val = raw["v"];

	if (tag === "nil") {
		return undefined;
	}
	if (tag === "number") {
		return decodeNumberComponent(raw, "number");
	}
	if (tag === "Vector3") {
		const nums = decodeNumberTuple(val, 3, "Vector3");
		return new Vector3(nums[0], nums[1], nums[2]);
	}
	if (tag === "Vector2") {
		const nums = decodeNumberTuple(val, 2, "Vector2");
		return new Vector2(nums[0], nums[1]);
	}
	if (tag === "CFrame") {
		const nums = decodeNumberTuple(val, 12, "CFrame");
		return new CFrame(
			nums[0],
			nums[1],
			nums[2],
			nums[3],
			nums[4],
			nums[5],
			nums[6],
			nums[7],
			nums[8],
			nums[9],
			nums[10],
			nums[11],
		);
	}
	if (tag === "Color3") {
		const nums = decodeNumberTuple(val, 3, "Color3");
		return new Color3(nums[0], nums[1], nums[2]);
	}
	if (tag === "UDim") {
		const nums = decodeNumberTuple(val, 2, "UDim");
		return new UDim(nums[0], nums[1]);
	}
	if (tag === "UDim2") {
		const nums = decodeNumberTuple(val, 4, "UDim2");
		return new UDim2(nums[0], nums[1], nums[2], nums[3]);
	}
	if (tag === "BrickColor") {
		if (!typeIs(val, "string")) {
			fail(`Expected BrickColor value to be a color name string.`);
		}
		return new BrickColor(val as BrickColorName);
	}
	if (tag === "EnumItem") {
		if (!typeIs(val, "string")) {
			fail(`Expected EnumItem value to be a string like "Material.Wood".`);
		}
		return resolveEnumItemFromString(val);
	}
	if (tag === "NumberRange") {
		const nums = decodeNumberTuple(val, 2, "NumberRange");
		if (nums[0] > nums[1]) {
			fail(`Invalid NumberRange: min (${nums[0]}) cannot be greater than max (${nums[1]}).`);
		}
		return new NumberRange(nums[0], nums[1]);
	}
	if (tag === "Instance") {
		if (val === undefined) {
			return undefined;
		}
		return resolvePath(val, "Instance value");
	}

	fail(`Unsupported value type "${tag}" for writing.`);
}
