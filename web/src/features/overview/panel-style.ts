/** Presets keep saved settings independent of CSS, installed fonts and theme mode. */
export const styleOptions = [
	{
		key: "shape",
		label: "Shape",
		choices: {
			card: "Raised card",
			flat: "Flat",
			outline: "Outline",
			stripe: "Accent stripe",
		},
	},
	{
		key: "corners",
		label: "Corners",
		choices: {
			rounded: "Rounded",
			square: "Square",
			soft: "Subtle",
			round: "Extra round",
		},
	},
	{
		key: "padding",
		label: "Inner spacing",
		choices: { normal: "Standard", tight: "Narrow", roomy: "Roomy" },
	},
	{
		key: "font",
		label: "Typeface",
		choices: { default: "HomeOS", serif: "Serif", system: "System" },
	},
	{
		key: "color",
		label: "Color",
		choices: {
			surface: "Default",
			violet: "Violet",
			mint: "Mint",
			sky: "Sky",
			peach: "Peach",
		},
	},
	{
		key: "density",
		label: "Density",
		choices: { normal: "Standard", dense: "Dense", open: "Relaxed" },
	},
] as const;

type StyleOption = (typeof styleOptions)[number];

/** Validated appearance options for a single Overview widget. */
export type PanelStyle = Record<StyleOption["key"], string>;

/** Use the first choice for each missing or unsupported value. */
export function panelStyle(settings: unknown): PanelStyle {
	const values =
		settings && typeof settings === "object"
			? (settings as Record<string, unknown>)
			: {};
	const selected = {} as PanelStyle;
	for (const { key, choices } of styleOptions) {
		const value = values[key];
		selected[key] =
			typeof value === "string" && Object.hasOwn(choices, value)
				? value
				: (Object.keys(choices)[0] ?? "");
	}
	return selected;
}

/** Read a display preference saved in this browser. */
export function readPanelStyle(saved: string | null): PanelStyle {
	try {
		return panelStyle(saved && JSON.parse(saved));
	} catch {
		return panelStyle(null);
	}
}

/** Share the same appearance selectors between the sample and the dashboard. */
export function styleTokens(style: PanelStyle) {
	return styleOptions.map(({ key }) => `${key}-${style[key]}`).join(" ");
}
