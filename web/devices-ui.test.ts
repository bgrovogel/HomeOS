import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PROFILE_NAME = /\b(Alex|Sam|Riley|Casey|Family)\b/;
const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const MIGRATED_STYLES = [
	"src/features/devices/devices.css",
	"src/features/devices/device-summary.css",
	"src/features/devices/home-assistant.css",
] as const;

describe("migrated Devices stylesheets", () => {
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
			expect(
				source,
				`${path} should size interactive controls with the dense touch token`,
			).toContain("--hos-touch-dense");
		},
	);

	it("drops migrated Devices files from the shrinking allowlists", () => {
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
			"Migrated Devices stylesheets should leave the raw-colour allowlist",
		).not.toMatch(/devices\/(devices|device-summary|home-assistant)\.css/);
		expect(
			variableBlock,
			"Migrated Devices stylesheets should leave the legacy-variable allowlist",
		).not.toMatch(/devices\/(devices|device-summary|home-assistant)\.css/);
	});
});

describe("Direction D Devices markup", () => {
	it("renders the Devices page with shared cards, chips, fields and status", () => {
		// Arrange
		const devices = readFileSync("src/features/devices/devices.html", "utf8");
		const devicesSource = readFileSync(
			"src/features/devices/devices.ts",
			"utf8",
		);
		// Act
		const usesHeading = devices.includes('id="devices-heading">Devices');
		const usesCards = devices.includes("hos-card");
		const usesChips = devices.includes("hos-chip");
		const usesFields = devices.includes("hos-field");
		const usesStatus = devices.includes("hos-status-message");
		const usesIcons = devices.includes("hos-icon");
		const marksUnavailable = /unavailable|data-unavailable/.test(devices);
		// Assert
		expect(
			usesHeading,
			"Devices should use the Direction D Devices heading",
		).toBe(true);
		expect(
			usesCards,
			"Devices should present entity tiles in shared cards",
		).toBe(true);
		expect(
			usesChips,
			"Devices should filter categories with Direction D chips",
		).toBe(true);
		expect(
			usesFields,
			"Devices should label search and category with shared fields",
		).toBe(true);
		expect(
			usesStatus,
			"Devices should report loading, empty and error states with shared status messages",
		).toBe(true);
		expect(
			usesIcons,
			"Devices should use the shared Lucide icon helper for stars and status",
		).toBe(true);
		expect(
			marksUnavailable,
			"Unavailable entities should keep a distinct dashed treatment",
		).toBe(true);
		expect(
			devicesSource,
			"Devices should import shared UI primitives",
		).toContain("shared/ui/");
		expect(
			devices,
			"Devices should keep the read-only connection explanation",
		).toContain("Device states are read-only here.");
		expect(
			devices,
			"Devices should keep the Manage connection shortcut",
		).toContain("Manage connection");
		expect(
			devices,
			"Devices should restore the Connecting and Disconnected header status",
		).toContain("health()");
		expect(
			devices,
			"A starred entity should offer an Unfavorite accessible name",
		).toContain("Unfavorite");
		expect(
			devices,
			"A starred entity should use the filled star icon",
		).toContain("star-filled");
	});

	it("renders Overview device summaries with shared cards and a 44 px Open devices link", () => {
		// Arrange
		const summary = readFileSync(
			"src/features/devices/device-summary.html",
			"utf8",
		);
		const summarySource = readFileSync(
			"src/features/devices/device-summary.ts",
			"utf8",
		);
		const summaryCss = readFileSync(
			"src/features/devices/device-summary.css",
			"utf8",
		);
		// Act
		const usesCards =
			summary.includes("hos-card") || summary.includes("glance");
		const usesIcons = summary.includes("hos-icon");
		// Assert
		expect(
			usesCards,
			"Overview device summaries should use the Direction D glance layout",
		).toBe(true);
		expect(
			usesIcons,
			"Overview device summaries should use the shared icon helper",
		).toBe(true);
		expect(
			summary,
			"Overview device summaries should keep the Open devices shortcut",
		).toContain("Open devices");
		expect(
			summarySource,
			"Overview device summaries should use a dedicated migrated stylesheet",
		).toContain("device-summary.css");
		expect(
			summaryCss,
			"Open devices should meet the dense touch target",
		).toContain("min-height: var(--hos-touch-dense)");
		expect(
			summaryCss,
			"Open devices should also meet the dense touch width",
		).toContain("min-width: var(--hos-touch-dense)");
	});

	it("keeps the Home Assistant Settings card on shared primitives", () => {
		// Arrange
		const settings = readFileSync(
			"src/features/devices/home-assistant.html",
			"utf8",
		);
		const settingsSource = readFileSync(
			"src/features/devices/home-assistant.ts",
			"utf8",
		);
		// Assert
		expect(
			settings,
			"Home Assistant Settings should keep the last-known-status recovery message",
		).toContain(
			"Could not check the connection. Showing the last known status.",
		);
		expect(
			settingsSource,
			"Home Assistant Settings should use a dedicated migrated stylesheet",
		).toContain("home-assistant.css");
		expect(
			settings.includes("hos-button") || settings.includes("hos-field"),
			"Home Assistant Settings should use shared buttons or fields",
		).toBe(true);
	});
});
