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
	it("keeps unsupported widgets hidden when another screen reveals its own panels", () => {
		// Arrange
		const layouts = display();
		layouts.update("Cameras", { visible: false });
		layouts.update("Calendar", { visible: false });

		// Act
		layouts.revealAll(["Calendar"]);

		// Assert
		const cards = layouts.active().tiles;
		expect(
			cards.find((tile) => tile.type === "Cameras")?.visible,
			"Camera visibility on another display stays private to that choice",
		).toBe(false);
		expect(
			cards.find((tile) => tile.type === "Calendar")?.visible,
			"The requested panel can be seen again",
		).toBe(true);
	});

	it("does not restore a stale zoom or board after another tab saves a new layout", () => {
		// Arrange
		const saved = new Map<string, string>();
		const previous = display(saved);
		previous.space("compact");
		previous.reset("110");
		const current = display(saved);
		current.name("rename", "New board");

		// Act
		const scale = previous.undo();

		// Assert
		expect(
			scale,
			"Stale undo must not return a scale to write",
		).toBeUndefined();
		expect(
			previous.conflict(),
			"Announce the newer tab before attempting a rollback",
		).toBe(true);
		expect(
			previous.active().spacing,
			"The stale browser keeps the unmodified layout",
		).toBe("comfortable");
		expect(display(saved).active().name, "The new board stays saved").toBe(
			"New board",
		);
	});
	it("undoes a layout edit through the normal save path without rolling back local filters", () => {
		// Arrange
		const storage = new Map<string, string>();
		let uploads = 0;
		const layouts = new Dashboards(
			(key) => storage.get(key) ?? null,
			(key, value) => {
				storage.set(key, value);
				return true;
			},
			{ Calendar: ["period"] },
			false,
			() => uploads++,
		);
		const calendar = layouts
			.active()
			.tiles.find((tile) => tile.type === "Calendar");
		if (!calendar) throw Error("Missing calendar");

		// Act
		layouts.update("Calendar", { width: "compact" });
		layouts.preferences(calendar)?.setItem("period", "week");
		layouts.undo();
		const restored = display(storage);

		// Assert
		expect(
			restored.active().tiles.find((tile) => tile.type === "Calendar")?.width,
			"Reload reads the restored width",
		).toBe("full");
		expect(
			layouts.preferences(calendar)?.getItem("period"),
			"Calendar changes do not belong to layout history",
		).toBe("week");
		expect(
			uploads,
			"Linked displays publish both the original edit and its inverse",
		).toBe(2);
		expect(layouts.undoLabel(), "Undo does not become a new edit").toBe("");
	});

	it("clears local history when another display replaces the layout", () => {
		// Arrange
		const layouts = display();
		layouts.name("create", "Draft");
		const shared = layouts.share();
		const remote = shared[1];
		if (!remote) throw Error("Missing shared dashboard");
		remote.name = "Updated remotely";

		// Act
		layouts.receive(layouts.prepare(shared));
		layouts.undo();

		// Assert
		expect(
			layouts.active().name,
			"Old history cannot replace a newer remote layout",
		).toBe("Updated remotely");
	});

	it("restores a deleted dashboard and reverses a bulk reveal as a single operation", () => {
		// Arrange
		const layouts = display();
		layouts.name("create", "Demo");
		layouts.update("Calendar", { visible: false });
		layouts.revealAll(["Calendar", "Import preview"]);
		layouts.remove();

		// Act
		layouts.undo();
		const board = layouts.active();
		layouts.undo();

		// Assert
		expect(board.name, "Restore reselects the deleted dashboard").toBe("Demo");
		expect(
			board.tiles.every((tile) => tile.visible),
			"The restored dashboard matches its state before deletion",
		).toBe(true);
		expect(
			layouts.active().tiles.filter((tile) => !tile.visible).length,
			"One undo hides both previously hidden widgets",
		).toBe(2);
	});

	it("bounds history and ignores repeated settings, board switches and reloads", () => {
		// Arrange
		const saved = new Map<string, string>();
		const layouts = display(saved);
		for (let change = 1; change <= 21; change++)
			layouts.name("rename", "Version " + change);
		layouts.name("rename", "Version 21");

		// Act
		for (let count = 0; count < 21; count++) layouts.undo();
		const oldest = layouts.active().name;
		layouts.name("create", "Alternative");
		const reloaded = display(saved);
		layouts.select(0);

		// Assert
		expect(oldest, "Keep only twenty distinct edits").toBe("Version 1");
		expect(reloaded.undoLabel(), "History belongs to the open tab").toBe("");
		expect(
			layouts.undoLabel(),
			"Switching clears unrelated dashboard changes",
		).toBe("");
	});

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
