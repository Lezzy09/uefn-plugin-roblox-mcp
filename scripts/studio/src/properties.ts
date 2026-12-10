import { isRecord } from "./context";

const SKIP_DEFAULT_PROPERTIES = new Set<string>(["Parent", "Source", "LinkedSource"]);

const FALLBACK_PROPERTIES: ReadonlyArray<[string, ReadonlyArray<string>]> = [
	["Instance", ["Archivable"]],
	[
		"BasePart",
		[
			"Position",
			"Orientation",
			"CFrame",
			"Size",
			"Color",
			"BrickColor",
			"Material",
			"MaterialVariant",
			"Transparency",
			"Reflectance",
			"Anchored",
			"CanCollide",
			"CanTouch",
			"CanQuery",
			"CastShadow",
			"Massless",
			"Locked",
			"CollisionGroup",
			"CustomPhysicalProperties",
			"AssemblyLinearVelocity",
			"AssemblyAngularVelocity",
			"RootPriority",
			"TopSurface",
			"BottomSurface",
		],
	],
	["Part", ["Shape"]],
	["MeshPart", ["MeshId", "TextureID", "CollisionFidelity", "RenderFidelity", "DoubleSided"]],
	["UnionOperation", ["CollisionFidelity", "RenderFidelity", "UsePartColor"]],
	["TrussPart", ["Style"]],
	["Seat", ["Disabled", "Occupant"]],
	["VehicleSeat", ["Disabled", "Occupant", "MaxSpeed", "Torque", "TurnSpeed", "HeadsUpDisplay"]],
	["SpawnLocation", ["AllowTeamChangeOnTouch", "Duration", "Enabled", "Neutral", "TeamColor"]],
	["Model", ["PrimaryPart", "WorldPivot", "LevelOfDetail", "ModelStreamingMode"]],
	[
		"GuiObject",
		[
			"Position",
			"Size",
			"AnchorPoint",
			"Rotation",
			"Visible",
			"ZIndex",
			"LayoutOrder",
			"BackgroundColor3",
			"BackgroundTransparency",
			"BorderColor3",
			"BorderSizePixel",
			"BorderMode",
			"ClipsDescendants",
			"Active",
			"Selectable",
			"SizeConstraint",
			"AutomaticSize",
			"AbsolutePosition",
			"AbsoluteSize",
		],
	],
	["LayerCollector", ["Enabled", "ResetOnSpawn", "ZIndexBehavior"]],
	["ScreenGui", ["DisplayOrder", "IgnoreGuiInset", "ClipToDeviceSafeArea"]],
	["BillboardGui", ["Adornee", "AlwaysOnTop", "Size", "StudsOffset", "MaxDistance", "Active", "LightInfluence"]],
	["SurfaceGui", ["Adornee", "Face", "AlwaysOnTop", "CanvasSize", "PixelsPerStud", "SizingMode", "LightInfluence"]],
	[
		"TextLabel",
		[
			"Text",
			"TextColor3",
			"TextSize",
			"TextScaled",
			"TextWrapped",
			"TextTransparency",
			"TextStrokeColor3",
			"TextStrokeTransparency",
			"TextXAlignment",
			"TextYAlignment",
			"Font",
			"FontFace",
			"RichText",
			"MaxVisibleGraphemes",
			"LineHeight",
		],
	],
	[
		"TextButton",
		[
			"Text",
			"TextColor3",
			"TextSize",
			"TextScaled",
			"TextWrapped",
			"TextTransparency",
			"TextStrokeColor3",
			"TextStrokeTransparency",
			"TextXAlignment",
			"TextYAlignment",
			"Font",
			"FontFace",
			"RichText",
			"MaxVisibleGraphemes",
			"LineHeight",
			"AutoButtonColor",
			"Modal",
			"Selected",
		],
	],
	[
		"TextBox",
		[
			"Text",
			"TextColor3",
			"TextSize",
			"TextScaled",
			"TextWrapped",
			"TextTransparency",
			"TextStrokeColor3",
			"TextStrokeTransparency",
			"TextXAlignment",
			"TextYAlignment",
			"Font",
			"FontFace",
			"RichText",
			"MaxVisibleGraphemes",
			"LineHeight",
			"PlaceholderText",
			"PlaceholderColor3",
			"ClearTextOnFocus",
			"MultiLine",
			"TextEditable",
		],
	],
	[
		"ImageLabel",
		[
			"Image",
			"ImageColor3",
			"ImageTransparency",
			"ImageRectOffset",
			"ImageRectSize",
			"ScaleType",
			"SliceCenter",
			"SliceScale",
			"TileSize",
			"ResampleMode",
		],
	],
	[
		"ImageButton",
		[
			"Image",
			"ImageColor3",
			"ImageTransparency",
			"ImageRectOffset",
			"ImageRectSize",
			"ScaleType",
			"SliceCenter",
			"SliceScale",
			"TileSize",
			"ResampleMode",
			"AutoButtonColor",
			"HoverImage",
			"PressedImage",
		],
	],
	[
		"ScrollingFrame",
		[
			"CanvasSize",
			"CanvasPosition",
			"AutomaticCanvasSize",
			"ScrollBarThickness",
			"ScrollBarImageColor3",
			"ScrollBarImageTransparency",
			"ScrollingDirection",
			"ScrollingEnabled",
			"ElasticBehavior",
		],
	],
	[
		"UIListLayout",
		[
			"FillDirection",
			"HorizontalAlignment",
			"VerticalAlignment",
			"SortOrder",
			"Padding",
			"Wraps",
			"HorizontalFlex",
			"VerticalFlex",
			"ItemLineAlignment",
		],
	],
	[
		"UIGridLayout",
		[
			"CellPadding",
			"CellSize",
			"FillDirection",
			"FillDirectionMaxCells",
			"HorizontalAlignment",
			"VerticalAlignment",
			"SortOrder",
			"StartCorner",
		],
	],
	["UIPadding", ["PaddingTop", "PaddingBottom", "PaddingLeft", "PaddingRight"]],
	["UICorner", ["CornerRadius"]],
	["UIStroke", ["Color", "Thickness", "Transparency", "ApplyStrokeMode", "LineJoinMode", "Enabled"]],
	["UIAspectRatioConstraint", ["AspectRatio", "AspectType", "DominantAxis"]],
	["UISizeConstraint", ["MinSize", "MaxSize"]],
	["UIScale", ["Scale"]],
	["UIGradient", ["Color", "Transparency", "Offset", "Rotation", "Enabled"]],
	["Light", ["Enabled", "Brightness", "Color", "Shadows"]],
	["PointLight", ["Range"]],
	["SpotLight", ["Range", "Angle", "Face"]],
	["SurfaceLight", ["Range", "Angle", "Face"]],
	[
		"Sound",
		[
			"SoundId",
			"Volume",
			"PlaybackSpeed",
			"Looped",
			"Playing",
			"TimePosition",
			"TimeLength",
			"RollOffMode",
			"RollOffMinDistance",
			"RollOffMaxDistance",
			"SoundGroup",
			"PlayOnRemove",
		],
	],
	["BaseScript", ["Enabled", "Disabled", "RunContext"]],
	["ValueBase", ["Value"]],
	[
		"Humanoid",
		[
			"Health",
			"MaxHealth",
			"WalkSpeed",
			"JumpPower",
			"JumpHeight",
			"UseJumpPower",
			"HipHeight",
			"AutoRotate",
			"AutoJumpEnabled",
			"RigType",
			"DisplayName",
			"DisplayDistanceType",
			"HealthDisplayType",
			"BreakJointsOnDeath",
			"EvaluateStateMachine",
			"PlatformStand",
			"Sit",
			"FloorMaterial",
			"MoveDirection",
		],
	],
	["Attachment", ["Position", "Orientation", "CFrame", "Axis", "SecondaryAxis", "WorldPosition", "WorldCFrame", "Visible"]],
	["Constraint", ["Attachment0", "Attachment1", "Enabled", "Visible", "Color"]],
	["WeldConstraint", ["Part0", "Part1", "Enabled", "Active"]],
	["JointInstance", ["Part0", "Part1", "C0", "C1", "Enabled", "Active"]],
	[
		"HingeConstraint",
		[
			"ActuatorType",
			"AngularVelocity",
			"MotorMaxAcceleration",
			"MotorMaxTorque",
			"ServoMaxTorque",
			"TargetAngle",
			"LimitsEnabled",
			"LowerAngle",
			"UpperAngle",
			"Restitution",
		],
	],
	["SpringConstraint", ["Damping", "FreeLength", "Stiffness", "MaxForce", "LimitsEnabled", "MinLength", "MaxLength", "Coils", "Radius"]],
	["RopeConstraint", ["Length", "Restitution", "Thickness", "WinchEnabled", "WinchForce", "WinchSpeed", "WinchTarget"]],
	["RodConstraint", ["Length", "Thickness", "LimitsEnabled", "LimitAngle0", "LimitAngle1"]],
	["AlignPosition", ["Mode", "Position", "MaxForce", "MaxVelocity", "Responsiveness", "RigidityEnabled", "ApplyAtCenterOfMass"]],
	["AlignOrientation", ["Mode", "CFrame", "MaxTorque", "MaxAngularVelocity", "Responsiveness", "RigidityEnabled"]],
	["LinearVelocity", ["VelocityConstraintMode", "VectorVelocity", "LineDirection", "LineVelocity", "MaxForce", "RelativeTo"]],
	["AngularVelocity", ["AngularVelocity", "MaxTorque", "RelativeTo"]],
	[
		"ProximityPrompt",
		[
			"ActionText",
			"ObjectText",
			"KeyboardKeyCode",
			"HoldDuration",
			"MaxActivationDistance",
			"Enabled",
			"RequiresLineOfSight",
			"Exclusivity",
			"Style",
			"UIOffset",
		],
	],
	["ClickDetector", ["MaxActivationDistance", "CursorIcon"]],
	[
		"ParticleEmitter",
		[
			"Enabled",
			"Texture",
			"Color",
			"Size",
			"Transparency",
			"Lifetime",
			"Rate",
			"Speed",
			"SpreadAngle",
			"EmissionDirection",
			"LightEmission",
			"LightInfluence",
			"LockedToPart",
		],
	],
	[
		"Beam",
		[
			"Attachment0",
			"Attachment1",
			"Enabled",
			"Color",
			"Transparency",
			"Width0",
			"Width1",
			"Texture",
			"TextureLength",
			"TextureSpeed",
			"CurveSize0",
			"CurveSize1",
			"FaceCamera",
			"Segments",
		],
	],
	["Trail", ["Attachment0", "Attachment1", "Enabled", "Color", "Transparency", "Lifetime", "MinLength", "FaceCamera", "Texture", "WidthScale"]],
	["Decal", ["Texture", "Color3", "Transparency", "Face", "ZIndex"]],
	["Texture", ["StudsPerTileU", "StudsPerTileV", "OffsetStudsU", "OffsetStudsV"]],
	["SpecialMesh", ["MeshType", "MeshId", "TextureId", "Scale", "Offset", "VertexColor"]],
	["Highlight", ["Enabled", "Adornee", "DepthMode", "FillColor", "FillTransparency", "OutlineColor", "OutlineTransparency"]],
	["Camera", ["CFrame", "Focus", "CameraType", "CameraSubject", "FieldOfView", "ViewportSize"]],
	["Team", ["TeamColor", "AutoAssignable"]],
	["Tool", ["CanBeDropped", "Enabled", "Grip", "ManualActivationOnly", "RequiresHandle", "ToolTip", "TextureId"]],
	["Animation", ["AnimationId"]],
	["Atmosphere", ["Density", "Offset", "Color", "Decay", "Glare", "Haze"]],
	["Sky", ["CelestialBodiesShown", "MoonAngularSize", "SunAngularSize", "StarCount", "SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp"]],
	[
		"Lighting",
		[
			"Ambient",
			"OutdoorAmbient",
			"Brightness",
			"ClockTime",
			"TimeOfDay",
			"GeographicLatitude",
			"ColorShift_Bottom",
			"ColorShift_Top",
			"EnvironmentDiffuseScale",
			"EnvironmentSpecularScale",
			"ExposureCompensation",
			"FogColor",
			"FogEnd",
			"FogStart",
			"GlobalShadows",
			"ShadowSoftness",
			"Technology",
		],
	],
	[
		"Workspace",
		[
			"Gravity",
			"FallenPartsDestroyHeight",
			"AirDensity",
			"GlobalWind",
			"StreamingEnabled",
			"StreamingMinRadius",
			"StreamingTargetRadius",
			"CurrentCamera",
			"DistributedGameTime",
		],
	],
	["Terrain", ["WaterColor", "WaterReflectance", "WaterTransparency", "WaterWaveSize", "WaterWaveSpeed", "Decoration"]],
	[
		"StarterPlayer",
		[
			"CharacterWalkSpeed",
			"CharacterJumpPower",
			"CharacterJumpHeight",
			"CharacterUseJumpPower",
			"AutoJumpEnabled",
			"CameraMode",
			"CameraMaxZoomDistance",
			"CameraMinZoomDistance",
			"DevCameraOcclusionMode",
			"EnableMouseLockOption",
			"LoadCharacterAppearance",
		],
	],
	["Players", ["MaxPlayers", "CharacterAutoLoads", "RespawnTime"]],
	["SoundService", ["AmbientReverb", "DistanceFactor", "DopplerScale", "RolloffScale", "RespectFilteringEnabled"]],
];

const reflectionCache = new Map<string, Array<string>>();
let reflectionChecked = false;
let reflectionService: ReflectionService | undefined;

function getReflectionService(): ReflectionService | undefined {
	if (!reflectionChecked) {
		reflectionChecked = true;
		const [ok, svc] = pcall(() => game.GetService("ReflectionService"));
		if (ok) {
			reflectionService = svc;
		}
	}
	return reflectionService;
}

function tryReflectProperties(className: string): Array<string> | undefined {
	const cached = reflectionCache.get(className);
	if (cached !== undefined) {
		return cached;
	}
	const svc = getReflectionService();
	if (svc === undefined) {
		return undefined;
	}

	const [ok, rawList] = pcall(() => svc.GetPropertiesOfClass(className));
	if (!ok || !typeIs(rawList, "table")) {
		return undefined;
	}

	const names: Array<string> = [];
	const seen = new Set<string>();
	for (const entry of rawList) {
		if (!isRecord(entry)) {
			continue;
		}
		const name = entry["Name"];
		if (!typeIs(name, "string") || SKIP_DEFAULT_PROPERTIES.has(name) || seen.has(name)) {
			continue;
		}
		const display = entry["Display"];
		if (isRecord(display) && display["Deprecated"] === true) {
			continue;
		}
		const permits = entry["Permits"];
		if (isRecord(permits) && permits["Read"] === undefined) {
			continue;
		}
		seen.add(name);
		names.push(name);
	}

	if (names.size() === 0) {
		return undefined;
	}
	reflectionCache.set(className, names);
	return names;
}

export function getPropertyNamesForInstance(instance: Instance): Array<string> {
	const [okClass, className] = pcall(() => instance.ClassName);
	if (okClass && typeIs(className, "string")) {
		const reflected = tryReflectProperties(className);
		if (reflected !== undefined) {
			return reflected;
		}
	}

	const names: Array<string> = [];
	const seen = new Set<string>();
	for (const [baseClass, props] of FALLBACK_PROPERTIES) {
		const [okIsA, matches] = pcall(() => instance.IsA(baseClass as keyof Instances));
		if (okIsA && matches) {
			for (const prop of props) {
				if (!seen.has(prop)) {
					seen.add(prop);
					names.push(prop);
				}
			}
		}
	}
	return names;
}

export function readProperty(instance: Instance, propName: string): LuaTuple<[boolean, unknown]> {
	return pcall(() => (instance as unknown as Record<string, unknown>)[propName]);
}

export function writeProperty(instance: Instance, propName: string, value: unknown): LuaTuple<[boolean, unknown]> {
	return pcall(() => {
		(instance as unknown as Record<string, unknown>)[propName] = value;
	});
}
