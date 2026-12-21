import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { personSlotFor } from "./src/shared/ui/person";

const PROFILE_NAME = /\b(Alex|Sam|Riley|Casey|Family)\b/;
const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const MIGRATED_STYLES = [
	"src/features/calendar/agenda.css",
	"src/features/calendar/editor.css",
	"src/features/overview/overview-card.css",
	"src/features/cameras/camera-widget.css",
] as const;

describe("person colour slots for calendar profiles", () => {
	it("gives three household profiles distinct slots without using names in CSS", () => {
		// Arrange
		const owners = ["Alex", "Sam", "Riley"];
		// Act
		const slots = [
			personSlotFor("Alex", owners),
			personSlotFor("Sam", owners),
			personSlotFor("Riley", owners),
			personSlotFor("Family", owners),
		];
		const agendaCss = readFileSync("src/features/calendar/agenda.css", "utf8");
		// Assert
		expect(
			new Set(slots).size,
			"Three profiles plus Family should each receive a distinct person slot",
		).toBe(4);
		expect(
			agendaCss,
			"Calendar CSS should colour events with person-slot tokens",
		).toContain("--hos-person-1-soft");
		expect(
			agendaCss,
			"Calendar CSS should not key colours by a household profile name",
		).not.toMatch(PROFILE_NAME);
	});
});

describe("migrated Overview and Calendar stylesheets", () => {
	it.each(MIGRATED_STYLES)(
		"keeps %s free of raw colour and profile names",
		(path) => {
			// Arrange
			const source = readFileSync(path, "utf8");
			// Act
			const hasRawColour = HEX_OR_FUNCTIONAL_COLOR.test(source);
			const hasProfileName = PROFILE_NAME.test(source);
			// Assert
			expect(
				hasRawColour,
				`${path} should use semantic --hos-* tokens instead of raw colour`,
			).toBe(false);
			expect(
				hasProfileName,
				`${path} should not mention a household profile name`,
			).toBe(false);
		},
	);

	it("drops migrated Overview and Calendar files from the shrinking allowlists", () => {
		// Arrange
		const conventions = readFileSync("theme-conventions.test.ts", "utf8");
		// Act
		const hexBlock = conventions.slice(
			conventions.indexOf("LEGACY_HEX_ALLOWLIST"),
			conventions.indexOf("LEGACY_THEME_SELECTOR_ALLOWLIST"),
		);
		const variableBlock = conventions.slice(
			conventions.indexOf("LEGACY_VARIABLE_ALLOWLIST"),
			conventions.indexOf("function lineIssues"),
		);
		// Assert
		expect(
			hexBlock,
			"Migrated calendar stylesheets should leave the raw-colour allowlist",
		).not.toMatch(/calendar\/(agenda|editor)\.css/);
		expect(
			variableBlock,
			"Migrated calendar and camera widget stylesheets should leave the legacy-variable allowlist",
		).not.toMatch(/calendar\/(agenda|editor)\.css|cameras\/camera-widget\.css/);
	});
});

describe("Direction D Overview and Calendar markup", () => {
	it("uses Today as the Overview heading and keeps import preview reachable", () => {
		// Arrange
		const dashboard = readFileSync("dashboard.html", "utf8");
		// Act
		const heading = dashboard.includes('id="overview-heading">Today');
		const importSwitch = dashboard.includes("Show {{panel}} on Overview");
		// Assert
		expect(heading, "Overview should use the Direction D Today heading").toBe(
			true,
		);
		expect(
			importSwitch,
			"Import preview should stay reachable from the Overview panel switch",
		).toBe(true);
	});

	it("renders calendar person chips, go-to date and shared UI primitives", () => {
		// Arrange
		const agenda = readFileSync("src/features/calendar/agenda.html", "utf8");
		const editor = readFileSync("src/features/calendar/editor.html", "utf8");
		const agendaSource = readFileSync(
			"src/features/calendar/agenda.ts",
			"utf8",
		);
		// Act
		const usesChips =
			agenda.includes("hos-chip") || agenda.includes("hos-avatar");
		const usesGoTo = /Go to/.test(agenda);
		const usesPrimitives =
			agendaSource.includes("shared/ui/") && editor.includes("hos-");
		// Assert
		expect(
			usesChips,
			"Calendar should show person filter chips with shared avatars or chips",
		).toBe(true);
		expect(usesGoTo, "Calendar should keep a Go to date control").toBe(true);
		expect(
			usesPrimitives,
			"Calendar views and the event editor should use shared UI primitives",
		).toBe(true);
	});
});
