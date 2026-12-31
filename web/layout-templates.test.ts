import { describe, expect, it } from "vitest";
import {
	Dashboards,
	dashboardPanels,
} from "./src/features/overview/dashboards";
import { layoutTemplates } from "./src/features/overview/layout-templates";

function screen(saved = new Map<string, string>()) {
	return new Dashboards(
		(key) => saved.get(key) ?? null,
		(key, value) => {
			saved.set(key, value);
			return true;
		},
		{},
	);
}

describe("Overview templates", () => {
	for (const scenario of ["stale", "full"] as const) {
		it(
			"rejects template creation without selecting a phantom board when storage is " +
				scenario,
			() => {
				// Arrange
				let written: string | null = null;
				const boards = new Dashboards(
					() => written,
					() => false,
					{},
				);
				const original = boards.active();
				if (scenario === "stale") written = "changed elsewhere";

				// Act
				const problem = boards.name(layoutTemplates[0], "Test plan");

				// Assert
				expect(
					problem,
					"Failed saves report the error to the chooser",
				).toContain("reload");
				expect(
					boards.active(),
					"An unsaved board is never shown as selected",
				).toBe(original);
				expect(
					boards.undoLabel(),
					"Failed creation cannot change history",
				).toBe("");
				expect(
					boards.conflict(),
					"The existing stale or full storage control prevents retries",
				).toBe(true);
			},
		);
	}

	for (const template of layoutTemplates) {
		it(
			"creates only the previewed widgets for " +
				template.title +
				" and keeps hidden controls recoverable",
			() => {
				// Arrange
				const storage = new Map<string, string>();
				const layouts = screen(storage);
				layouts.update("Calendar", { width: "compact" });

				// Act
				const problem = layouts.name(template, "Test board");
				const saved = screen(storage).active();

				// Assert
				expect(problem, "The preset creates an independent board").toBe("");
				expect(
					saved.tiles
						.filter((tile) => tile.visible)
						.map(({ type, width, height }) => ({ type, width, height })),
					"Reload should show the exact preview order and dimensions",
				).toEqual(template.tiles);
				expect(
					saved.tiles.map((tile) => tile.type).sort(),
					"The editor keeps every original panel exactly once",
				).toEqual([...dashboardPanels].sort());
				expect(
					saved.tiles.every(
						(tile) => Object.keys(tile.preferences).length === 0,
					),
					"A preset cannot import another profile's filters or camera pins",
				).toBe(true);
			},
		);
	}
	it("keeps template defaults isolated, checks duplicate names, and supports Undo", () => {
		// Arrange
		const layouts = screen();
		const original = layouts.active();
		const [family] = layoutTemplates;
		layouts.name(family, "Family plan");
		layouts.update("Calendar", { visible: false });

		// Act
		const duplicate = layouts.name(family, " family plan ");
		layouts.undo();
		const restored = layouts.active();
		layouts.undo();

		// Assert
		expect(
			duplicate,
			"Built-in templates follow the regular duplicate name rules",
		).toContain("different");
		expect(
			restored.tiles.find((tile) => tile.type === "Calendar")?.visible,
			"Undo restores the starter calendar",
		).toBe(true);
		expect(
			layouts.active(),
			"Undo creation goes back to the existing dashboard",
		).toBe(original);
		expect(layouts.boards(), "No residual copy remains").toHaveLength(1);
	});
});
