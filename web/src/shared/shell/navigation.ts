/** One dashboard destination shown by the shell. */
export interface ShellNavItem {
	readonly id: string;
	readonly label: string;
}

/** Desktop sidebar group. */
export interface ShellNavGroup {
	readonly id: "family" | "home" | "system";
	readonly label: "Family" | "Home" | "System";
	readonly items: readonly ShellNavItem[];
}

/** Phone tab bar shows this many destinations before More. */
export const PHONE_TAB_COUNT = 4;

const GROUP_BY_ROUTE: Record<string, ShellNavGroup["id"]> = {
	overview: "family",
	calendar: "family",
	import: "family",
	chores: "family",
	rewards: "family",
	groceries: "family",
	meals: "family",
	devices: "home",
	cameras: "home",
	house: "home",
	profiles: "system",
	settings: "system",
};

const GROUP_LABEL: Record<ShellNavGroup["id"], ShellNavGroup["label"]> = {
	family: "Family",
	home: "Home",
	system: "System",
};

const ICON_BY_ROUTE: Record<string, string> = {
	overview: "calendar-check",
	calendar: "calendar",
	import: "calendar",
	profiles: "users",
	chores: "star",
	rewards: "gift",
	groceries: "shopping-basket",
	meals: "cooking-pot",
	devices: "cpu",
	cameras: "cctv",
	house: "box",
	settings: "settings",
};

/** Returns the vendored icon name for a dashboard route. */
export function iconForRoute(id: string): string {
	return ICON_BY_ROUTE[id] ?? "layout-grid";
}

/** Returns the first phone-tab destinations in the saved navigation order. */
export function phoneTabItems(
	items: readonly ShellNavItem[],
): readonly ShellNavItem[] {
	return items.slice(0, PHONE_TAB_COUNT);
}

/** Returns the destinations that stay behind More on a phone. */
export function phoneMoreItems(
	items: readonly ShellNavItem[],
): readonly ShellNavItem[] {
	return items.slice(PHONE_TAB_COUNT);
}

/** Groups destinations for the desktop sidebar while honouring saved order. */
export function desktopGroups(
	items: readonly ShellNavItem[],
): readonly ShellNavGroup[] {
	const buckets: Record<ShellNavGroup["id"], ShellNavItem[]> = {
		family: [],
		home: [],
		system: [],
	};
	const firstIndex: Record<ShellNavGroup["id"], number> = {
		family: Number.POSITIVE_INFINITY,
		home: Number.POSITIVE_INFINITY,
		system: Number.POSITIVE_INFINITY,
	};
	for (const [index, item] of items.entries()) {
		const group = GROUP_BY_ROUTE[item.id] ?? "system";
		buckets[group].push(item);
		firstIndex[group] = Math.min(firstIndex[group], index);
	}
	return (["family", "home", "system"] as const)
		.filter((group) => buckets[group].length > 0)
		.sort((left, right) => firstIndex[left] - firstIndex[right])
		.map((group) => ({
			id: group,
			label: GROUP_LABEL[group],
			items: buckets[group],
		}));
}
