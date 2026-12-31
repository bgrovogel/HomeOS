import { describe, expect, it } from "vitest";
import { Dashboards, panelName } from "./src/features/overview/dashboards";

function display(settings = new Map<string, string>()) {
	return new Dashboards(
		(key) => settings.get(key) ?? null,
		(key, value) => {
			settings.set(key, value);
			return true;
		},
		{},
	);
}

describe("display-local dashboards", () => {
	it("keeps widget filters on the screen across shared revisions", () => {
		// Arrange
		const layouts = new Dashboards(
			() => null,
			() => true,
			{ Calendar: ["period"] },
			false,
		);
		const calendar = layouts
			.active()
			.tiles.find((tile) => tile.type === "Calendar");
		if (!calendar) throw Error("Missing calendar");
		layouts.preferences(calendar)?.setItem("period", "demo");

		// Act
		const shared = layouts.share();
		layouts.receive(layouts.prepare(shared));
		const current = layouts
			.active()
			.tiles.find((tile) => tile.type === "Calendar");

		// Assert
		expect(
			JSON.stringify(shared),
			"The wire format excludes all browser preference keys",
		).not.toContain("preferences");
		expect(
			current?.preferences["period"],
			"A matching widget keeps its local selection",
		).toBe("demo");
	});
	it("keeps the last usable legacy layout when a snapshot has conflicting identities", () => {
		// Arrange
		const damaged = JSON.stringify({
			active: 1,
			boards: [
				{ id: 1, name: "Lobby", tiles: [] },
				{ id: 1, name: "Hallway", tiles: [] },
			],
		});
		const saved = new Map([
			["dashboards", damaged],
			["firstPanel", "Calendar"],
		]);

		// Act
		const layouts = display(saved);
		layouts.name("copy", "Temporary");

		// Assert
		expect(
			layouts.recovered(),
			"The display identifies a damaged snapshot",
		).toBe(true);
		expect(
			layouts.active().tiles[0]?.type,
			"The fallback retains the legacy starting position",
		).toBe("Calendar");
		expect(
			saved.get("dashboards"),
			"The unreadable snapshot remains available for recovery",
		).toBe(damaged);
	});

	it("preserves a full library when another creation exceeds the display limit", () => {
		// Arrange
		const stored = new Map<string, string>();
		const layouts = display(stored);
		for (let index = 1; index < 12; index++)
			layouts.name("create", `Layout ${index}`);
		const before = stored.get("dashboards");

		// Act
		const problem = layouts.name("copy", "Overflow");

		// Assert
		expect(
			problem,
			"The bound is explained when no more layouts fit",
		).toContain("12");
		expect(
			stored.get("dashboards"),
			"A failed addition does not replace another dashboard",
		).toBe(before);
	});

	it("reuses an available copy number without aliasing a sibling on reload", () => {
		// Arrange
		const saved = new Map<string, string>();
		const layouts = display(saved);
		layouts.duplicate("Calendar");
		layouts.duplicate("Calendar");
		layouts.update("Calendar copy 2", { height: "tall" });
		layouts.discard("Calendar copy 1");

		// Act
		layouts.duplicate("Calendar");
		const savedTiles = display(saved).active().tiles;
		const calendarTiles = savedTiles.filter((tile) => tile.type === "Calendar");

		// Assert
		expect(
			calendarTiles.map(panelName),
			"Each copy has a distinct control name",
		).toEqual(["Calendar", "Calendar copy 1", "Calendar copy 2"]);
		expect(
			calendarTiles.map((tile) => tile.height),
			"Reusing the first slot keeps the other copy's height",
		).toEqual(["auto", "auto", "tall"]);
	});

	it("rejects another widget at the limit without losing any saved settings", () => {
		// Arrange
		const layouts = display();
		for (let index = 0; index < 24; index++) layouts.duplicate("Calendar");
		const before = layouts.active();

		// Act
		const extra = layouts.duplicate("Calendar");

		// Assert
		expect(extra, "The full dashboard refuses the request").toBeUndefined();
		expect(
			layouts.active(),
			"The original dashboard is kept by reference",
		).toBe(before);
		expect(
			layouts.active().tiles,
			"A display holds at most 24 widgets",
		).toHaveLength(24);
	});
});
