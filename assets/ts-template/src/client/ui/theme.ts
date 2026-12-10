/** Single place to restyle the whole game: toy-like chunky painted wooden blocks. */

export const THEME = {
	colors: {
		ink: Color3.fromHex("#2B1B3D"),
		panel: Color3.fromHex("#FFF4DC"),
		panelAlt: Color3.fromHex("#F3E2BE"),
		panelLip: Color3.fromHex("#D4BE94"),
		sun: Color3.fromHex("#FFC629"),
		sunHover: Color3.fromHex("#FFD55A"),
		sunLip: Color3.fromHex("#CF8F0C"),
		teal: Color3.fromHex("#19A78B"),
		tealHover: Color3.fromHex("#23BE9F"),
		tealLip: Color3.fromHex("#0F7460"),
		tomato: Color3.fromHex("#F2513B"),
		tomatoHover: Color3.fromHex("#FF6C57"),
		tomatoLip: Color3.fromHex("#B8301E"),
		sky: Color3.fromHex("#4FB3F6"),
		skyHover: Color3.fromHex("#6FC3FA"),
		skyLip: Color3.fromHex("#2882C2"),
		muted: Color3.fromHex("#D5C8B3"),
		mutedLip: Color3.fromHex("#AD9E86"),
		mutedText: Color3.fromHex("#736482"),
		white: Color3.fromHex("#FFFFFF"),
		scrim: Color3.fromHex("#1E112B"),
		coinLight: Color3.fromHex("#FFE16B"),
		coinDeep: Color3.fromHex("#F09E12"),
		coinRim: Color3.fromHex("#D48006"),
	},

	fonts: {
		display: Font.fromEnum(Enum.Font.FredokaOne),
		body: Font.fromEnum(Enum.Font.BuilderSans),
		bodyMedium: Font.fromEnum(Enum.Font.BuilderSansMedium),
		bodyBold: Font.fromEnum(Enum.Font.BuilderSansBold),
	},

	radii: {
		sm: 8,
		md: 12,
		lg: 18,
		xl: 22,
		pill: 999,
	},

	stroke: {
		thick: 3,
		medium: 2.5,
		thin: 2,
	},

	lip: {
		button: 5,
		panel: 6,
		small: 3,
	},

	spacing: {
		xs: 4,
		sm: 8,
		md: 12,
		lg: 16,
		xl: 24,
	},

	durations: {
		fast: 0.12,
		normal: 0.22,
		slow: 0.35,
		toast: 3,
		settingsDebounce: 0.5,
		loadSlowTimeout: 10,
		streakWindow: 1.2,
		musicFadeIn: 2,
		musicDuck: 1,
	},

	scale: {
		designWidth: 1280,
		designHeight: 720,
		min: 0.75,
		max: 1.6,
	},

	/** Minimum virtual size so touch targets stay >= 44 real px even at min scale 0.75. */
	minTouchSize: 60,

	layers: {
		hud: 10,
		modal: 25,
		toasts: 40,
		fx: 50,
		loading: 100,
	},
} as const;
