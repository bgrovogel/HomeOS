import { describe, expect, it } from "vitest";
import { Dashboards } from "./src/features/overview/dashboards";
import {
	backupLimit,
	encodeBackup,
	parseBackup,
} from "./src/features/overview/layout-backup";

function boards(storage = new Map<string, string>(), publish?: () => void) {
	return new Dashboards(
		(key) => storage.get(key) ?? null,
		(key, value) => {
			storage.set(key, value);
			return true;
		},
		{ Calendar: ["range"] },
		false,
		publish,
	);
}

describe("portable layout backups", () => {
	it("restores a collection and its active selection, keeps local filters, publishes once and supports Undo", () => {
		// Arrange
		const source = boards();
		source.name("create", "Evening");
		source.duplicate("Calendar");
		source.update("Calendar", { width: "compact", height: "tall" });
		source.space("compact");
		const event = source
			.active()
			.tiles.find((tile) => tile.type === "Calendar");
		if (!event) throw Error("Test calendar missing");
		source.preferences(event)?.setItem("range", "source-only");
		const saved = new Map<string, string>();
		let uploads = 0;
		const target = boards(saved, () => uploads++);
		target.name("create", "Temporary");
		const local = target
			.active()
			.tiles.find((tile) => tile.type === "Calendar");
		if (!local) throw Error("No matching calendar");
		target.preferences(local)?.setItem("range", "local-only");
		uploads = 0;

		// Act
		const file = encodeBackup(source);
		const plan = parseBackup(file);
		const issue = target.restoreBackup(plan);
		const stored = boards(saved);
		const copied = stored
			.active()
			.tiles.find((tile) => tile.type === "Calendar");
		const writes = uploads;
		target.undo();

		// Assert
		expect(file, "Do not export local feature controls").not.toContain(
			"preferences",
		);
		expect(
			file,
			"No household filters travel to a different installation",
		).not.toContain("source-only");
		expect(issue, "The valid file applies").toBe("");
		expect(
			stored.active().name,
			"The exported active selection survives reload",
		).toBe("Evening");
		expect(
			stored.share(),
			"Every dashboard and copy is restored in order",
		).toEqual(source.share());
		expect(
			copied?.preferences.range,
			"Matching widgets keep this browser's settings",
		).toBe("local-only");
		expect(writes, "One restore is a single publishable edit").toBe(1);
		expect(target.active().name, "One undo restores the old library").toBe(
			"Temporary",
		);
		expect(uploads, "Undo is an ordinary shared revision").toBe(2);
	});

	it("refuses both stale snapshots and write failures without adding an undo entry", () => {
		// Arrange
		let saved: string | null = null;
		const stale = new Dashboards(
			() => saved,
			() => true,
			{},
		);
		const full = new Dashboards(
			() => null,
			() => false,
			{},
		);
		const source = boards();
		source.name("create", "Different board");
		const plan = parseBackup(encodeBackup(source));
		saved = "another tab wrote a layout";

		// Act
		const result = [stale, full].map((screen) => screen.restoreBackup(plan));

		// Assert
		expect(
			result.every((problem) => problem.length > 0),
			"The preview must stay open after the failure",
		).toBe(true);
		expect(
			[stale.active().name, full.active().name],
			"Neither draft can become active",
		).toEqual(["Overview", "Overview"]);
		expect(
			[stale.undoLabel(), full.undoLabel()],
			"No failed restore may pollute Undo",
		).toEqual(["", ""]);
	});

	it("rejects unsupported versions, secret fields, identity collisions, invalid widgets and external links", () => {
		// Arrange
		const file = encodeBackup(boards());
		const doc = JSON.parse(file) as ReturnType<typeof parseBackup>;
		const board = doc.boards[0];
		if (!board) throw Error("Missing dashboard");
		const tile = board.tiles[0];
		if (!tile) throw Error("Missing widget");
		const replace = (extra: Record<string, unknown>) =>
			JSON.stringify({
				...doc,
				boards: [
					{ ...board, tiles: [{ ...tile, ...extra }, ...board.tiles.slice(1)] },
				],
			});

		// Act
		const broken = [
			replace({ style: { ...tile.style, heading: "\ud800" } }),
			"{",
			"null",
			"[]",
			" ".repeat(backupLimit + 1),
			JSON.stringify({ ...doc, version: 2 }),
			JSON.stringify({ ...doc, active: 999 }),
			JSON.stringify({ ...doc, screen: "example" }),
			JSON.stringify({ ...doc, boards: [board, board] }),
			JSON.stringify({
				...doc,
				boards: [{ ...board, tiles: board.tiles.slice(1) }],
			}),
			replace({ preferences: { pin: "fake" } }),
			replace({ type: "Unsupported" }),
			replace({
				style: { ...tile.style, shortcut: "https://example.invalid" },
			}),
			replace({ visible: "true" }),
			replace({ height: "giant" }),
			replace({ copy: -2 }),
			replace({ style: { ...tile.style, heading: "x".repeat(49) } }),
		];

		// Assert
		for (const raw of broken)
			expect(
				() => parseBackup(raw),
				"An incompatible archive cannot be silently repaired",
			).toThrow();
	});
});
