import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	DESKTOP_MIN_PX,
	layoutForWidth,
	PHONE_MAX_PX,
	SHELL_BREAKPOINTS,
	WALL_MAX_PX,
	WALL_MIN_PX,
} from "./src/shared/shell/breakpoints";
import {
	ACTIVE_PROFILE_KEY,
	readActiveProfile,
	slotForProfile,
	writeActiveProfile,
} from "./src/shared/shell/display-account";
import {
	desktopGroups,
	PHONE_TAB_COUNT,
	phoneMoreItems,
	phoneTabItems,
	type ShellNavItem,
} from "./src/shared/shell/navigation";

const sampleNavigation: ShellNavItem[] = [
	{ id: "overview", label: "Overview" },
	{ id: "calendar", label: "Calendar" },
	{ id: "import", label: "Import preview" },
	{ id: "profiles", label: "Profiles" },
	{ id: "chores", label: "Chores" },
	{ id: "rewards", label: "Rewards" },
	{ id: "groceries", label: "Groceries" },
	{ id: "meals", label: "Meals" },
	{ id: "devices", label: "Devices" },
	{ id: "cameras", label: "Cameras" },
	{ id: "house", label: "3D house" },
	{ id: "settings", label: "Settings" },
];

describe("Direction D shell breakpoints", () => {
	it("documents one breakpoint set for phone, wall and desktop", () => {
		// Arrange
		const documented = SHELL_BREAKPOINTS;
		// Act
		const phone = documented.phone;
		const wall = documented.wall;
		const desktop = documented.desktop;
		// Assert
		expect(PHONE_MAX_PX, "Phone layout ends below 900 CSS pixels").toBe(899);
		expect(WALL_MIN_PX, "Wall layout starts at 900 CSS pixels").toBe(900);
		expect(WALL_MAX_PX, "Wall layout ends at 1399 CSS pixels").toBe(1399);
		expect(DESKTOP_MIN_PX, "Desktop layout starts at 1400 CSS pixels").toBe(
			1400,
		);
		expect(phone.maxPx, "The documented phone range should match").toBe(899);
		expect(wall.minPx, "The documented wall range should start at 900").toBe(
			900,
		);
		expect(wall.maxPx, "The documented wall range should end at 1399").toBe(
			1399,
		);
		expect(
			desktop.minPx,
			"The documented desktop range should start at 1400",
		).toBe(1400);
	});

	it.each([
		[430, "phone"],
		[899, "phone"],
		[900, "wall"],
		[1280, "wall"],
		[1399, "wall"],
		[1400, "desktop"],
		[1600, "desktop"],
	] as const)("classifies %s px as the %s layout", (width, layout) => {
		// Arrange
		const viewportWidth = width;
		// Act
		const resolved = layoutForWidth(viewportWidth);
		// Assert
		expect(
			resolved,
			`A ${viewportWidth} px viewport should use the ${layout} shell`,
		).toBe(layout);
	});

	it("keeps the documented media queries in the shell stylesheet", () => {
		// Arrange
		const css = readFileSync("src/shared/shell/app-shell.css", "utf8");
		// Act
		const phoneQuery = css.includes("@media (max-width: 899px)");
		const wallQuery = css.includes(
			"@media (min-width: 900px) and (max-width: 1399px)",
		);
		const desktopQuery = css.includes("@media (min-width: 1400px)");
		// Assert
		expect(
			phoneQuery,
			"Phone layout CSS should use the documented 899 px maximum",
		).toBe(true);
		expect(
			wallQuery,
			"Wall layout CSS should use the documented 900 to 1399 px range",
		).toBe(true);
		expect(
			desktopQuery,
			"Desktop layout CSS should use the documented 1400 px minimum",
		).toBe(true);
	});
});

describe("Direction D shell navigation", () => {
	it("keeps the saved navigation order on phone tabs and More", () => {
		// Arrange
		const items = sampleNavigation;
		// Act
		const tabs = phoneTabItems(items);
		const more = phoneMoreItems(items);
		// Assert
		expect(PHONE_TAB_COUNT, "Phone tabs show four destinations plus More").toBe(
			4,
		);
		expect(
			tabs.map((item) => item.id),
			"Phone tabs should follow the saved navigation order",
		).toEqual(["overview", "calendar", "import", "profiles"]);
		expect(
			more.map((item) => item.id),
			"More should list every remaining route in saved order",
		).toEqual([
			"chores",
			"rewards",
			"groceries",
			"meals",
			"devices",
			"cameras",
			"house",
			"settings",
		]);
	});

	it("groups desktop destinations without dropping a route", () => {
		// Arrange
		const items = sampleNavigation;
		// Act
		const groups = desktopGroups(items);
		const groupedIds = groups.flatMap((group) =>
			group.items.map((item) => item.id),
		);
		// Assert
		expect(
			groups.map((group) => group.id),
			"Desktop navigation should keep Family, Home and System groups",
		).toEqual(["family", "home", "system"]);
		expect(
			groupedIds.toSorted(),
			"Every existing dashboard route should appear in a desktop group",
		).toEqual(items.map((item) => item.id).toSorted());
	});

	it("moves a reordered route to the front of its desktop group", () => {
		// Arrange
		const items = [
			sampleNavigation[1],
			sampleNavigation[0],
			...sampleNavigation.slice(2),
		].filter((item): item is ShellNavItem => item !== undefined);
		// Act
		const groups = desktopGroups(items);
		const first = groups[0]?.items[0];
		// Assert
		expect(
			first?.id,
			"Desktop grouping should still honour a saved Calendar-first order",
		).toBe("calendar");
	});
});

describe("display account for this screen", () => {
	it("maps household profiles onto person slots without hard-coded colours", () => {
		// Arrange
		const owners = ["Alex", "Sam"];
		// Act
		const first = slotForProfile("Alex", owners);
		const second = slotForProfile("Sam", owners);
		const family = slotForProfile("Family", owners);
		// Assert
		expect(first, "The first household profile should use person slot 1").toBe(
			1,
		);
		expect(
			second,
			"The second household profile should use person slot 2",
		).toBe(2);
		expect(family, "Family should use a dedicated later person slot").toBe(5);
	});

	it("remembers the active profile for this display", () => {
		// Arrange
		const storage = new Map<string, string>();
		const memory = {
			getItem(key: string) {
				return storage.get(key) ?? null;
			},
			setItem(key: string, value: string) {
				storage.set(key, value);
			},
		};
		// Act
		writeActiveProfile(memory, "Sam");
		const restored = readActiveProfile(memory, ["Alex", "Sam"]);
		// Assert
		expect(
			storage.get(ACTIVE_PROFILE_KEY),
			"The display should persist the chosen profile name",
		).toBe("Sam");
		expect(
			restored,
			"Reload should restore the saved profile when it still exists",
		).toBe("Sam");
	});
});

describe("shared shell and primitive stylesheets", () => {
	it("keeps each shared component stylesheet under 6 kB and free of raw colour", () => {
		// Arrange
		const files = [
			...readdirSync("src/shared/ui")
				.filter((name) => name.endsWith(".css"))
				.map((name) => `src/shared/ui/${name}`),
			...readdirSync("src/shared/shell")
				.filter((name) => name.endsWith(".css"))
				.map((name) => `src/shared/shell/${name}`),
		];
		const hex = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
		// Act
		const oversized = files.filter(
			(file) => readFileSync(file, "utf8").length >= 6000,
		);
		const coloured = files.filter((file) =>
			hex.test(readFileSync(file, "utf8")),
		);
		// Assert
		expect(
			files.length,
			"Shared UI and shell stylesheets should exist",
		).toBeGreaterThan(8);
		expect(
			oversized,
			"Each shared component stylesheet should stay under 6 kB",
		).toEqual([]);
		expect(
			coloured,
			"Shared stylesheets should use semantic tokens instead of raw hex",
		).toEqual([]);
	});

	it("ships the Direction D shell and primitive folders", () => {
		// Arrange
		const required = [
			"src/shared/ui/button.ts",
			"src/shared/ui/field.ts",
			"src/shared/ui/card.ts",
			"src/shared/ui/chip.ts",
			"src/shared/ui/switch.ts",
			"src/shared/ui/dialog.ts",
			"src/shared/ui/avatar.ts",
			"src/shared/ui/status-message.ts",
			"src/shared/ui/icon.ts",
			"src/shared/shell/app-shell.ts",
			"src/shared/README.md",
		];
		// Act
		const missing = required.filter((file) => !existsSync(file));
		// Assert
		expect(
			missing,
			"Slice 2 should add the shared primitives and shell",
		).toEqual([]);
	});
});
