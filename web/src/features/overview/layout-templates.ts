import type { Panel } from "./dashboards";

/** A reusable visual plan with no access to household records or widget preferences. */
export type LayoutTemplate = {
	title: string;
	description: string;
	icon: string;
	tiles: readonly {
		type: Panel;
		width: "full" | "compact";
		height: "auto" | "short" | "tall";
	}[];
};

/** Starter layouts in the same order and sizes as their previews. */
export const layoutTemplates = [
	{
		title: "Family day",
		description: "Calendar first, with chores, rewards and dinner close by.",
		icon: "calendar",
		tiles: [
			{ type: "Calendar", width: "full", height: "tall" },
			{ type: "Chores today", width: "full", height: "auto" },
			{ type: "Reward points", width: "full", height: "auto" },
			{ type: "Tonight's dinner", width: "full", height: "auto" },
			{ type: "House & weather", width: "full", height: "auto" },
		],
	},
	{
		title: "Kitchen",
		description:
			"Plan dinner, check the grocery list and see what’s coming up.",
		icon: "chef-hat",
		tiles: [
			{ type: "Tonight's dinner", width: "full", height: "auto" },
			{ type: "Groceries left", width: "full", height: "short" },
			{ type: "Calendar", width: "full", height: "auto" },
			{ type: "Chores today", width: "compact", height: "short" },
		],
	},
	{
		title: "Kids’ routine",
		description:
			"Put chores and rewards first, followed by the family calendar.",
		icon: "star",
		tiles: [
			{ type: "Chores today", width: "full", height: "tall" },
			{ type: "Reward points", width: "compact", height: "short" },
			{ type: "Calendar", width: "full", height: "auto" },
		],
	},
	{
		title: "Home watch",
		description: "Keep cameras, favorite devices and weather in view.",
		icon: "camera",
		tiles: [
			{ type: "Cameras", width: "full", height: "tall" },
			{ type: "Device favorites", width: "full", height: "auto" },
			{ type: "Device states", width: "compact", height: "short" },
			{ type: "House & weather", width: "full", height: "auto" },
		],
	},
] as const satisfies readonly LayoutTemplate[];
