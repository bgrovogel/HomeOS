import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PROFILE_NAME = /\b(Alex|Sam|Riley|Casey|Family)\b/;
const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const LEGACY_THEME_VARIABLE =
	/var\(\s*--(?:page|text|muted|accent|button|button-text|secondary|surface|border|error)\b/;
const MIGRATED_STYLES = [
	"src/features/house/house.css",
	"src/features/cameras/camera-wall.css",
	"src/features/cameras/local-camera-layout.css",
] as const;

describe("migrated House and Cameras stylesheets", () => {
	it.each(MIGRATED_STYLES)(
		"keeps %s on semantic tokens without profile names or legacy variables",
		(path) => {
			// Arrange
			const source = readFileSync(path, "utf8");
			// Act
			const hasRawColour = HEX_OR_FUNCTIONAL_COLOR.test(source);
			const hasProfileName = PROFILE_NAME.test(source);
			const hasLegacyVariable = LEGACY_THEME_VARIABLE.test(source);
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
				hasLegacyVariable,
				`${path} should leave the legacy theme variable shim`,
			).toBe(false);
			expect(source, `${path} should read semantic HomeOS tokens`).toContain(
				"--hos-",
			);
		},
	);

	it("paints house chrome and camera tiles with Soft Violet tokens", () => {
		// Arrange
		const house = readFileSync("src/features/house/house.css", "utf8");
		const cameras = readFileSync(
			"src/features/cameras/camera-wall.css",
			"utf8",
		);
		const layout = readFileSync(
			"src/features/cameras/local-camera-layout.css",
			"utf8",
		);
		// Act
		const phoneRule = house.indexOf("@media (min-width: 900px)");
		const singleColumn = house.indexOf("grid-template-columns: minmax(0, 1fr)");
		// Assert
		expect(
			house,
			"The house stage should use the raised Soft Violet surface",
		).toContain("--hos-surface-raised");
		expect(
			house,
			"Selected house controls should use the soft accent surface",
		).toContain("--hos-accent-soft");
		expect(house, "House fields should keep the strong border token").toContain(
			"--hos-border-strong",
		);
		expect(
			cameras,
			"Camera tiles should sit on the Soft Violet surface",
		).toContain("--hos-surface");
		expect(
			layout,
			"Arrange tools should use the strong border token",
		).toContain("--hos-border-strong");
		expect(
			singleColumn,
			"Phone house layout should be the single-column base rule",
		).toBeGreaterThanOrEqual(0);
		expect(
			phoneRule,
			"Wider house columns should be added only after the phone base rule",
		).toBeGreaterThan(singleColumn);
	});

	it("drops migrated House and Cameras files from the shrinking allowlists", () => {
		// Arrange
		const conventions = readFileSync("theme-conventions.test.ts", "utf8");
		// Act
		const hexBlock = conventions.slice(
			conventions.indexOf("LEGACY_HEX_ALLOWLIST"),
			conventions.indexOf("LEGACY_THEME_SELECTOR_ALLOWLIST"),
		);
		const selectorBlock = conventions.slice(
			conventions.indexOf("LEGACY_THEME_SELECTOR_ALLOWLIST"),
			conventions.indexOf("LEGACY_VARIABLE_ALLOWLIST"),
		);
		const variableBlock = conventions.slice(
			conventions.indexOf("LEGACY_VARIABLE_ALLOWLIST"),
			conventions.indexOf("function lineIssues"),
		);
		// Assert
		expect(
			hexBlock,
			"Migrated house and camera stylesheets should leave the raw-colour allowlist",
		).not.toMatch(/house\/house\.css|cameras\/camera-wall\.css/);
		expect(
			selectorBlock,
			"The house stylesheet should leave the theme-selector allowlist",
		).not.toContain("src/features/house/house.css");
		expect(
			variableBlock,
			"Migrated house styles should leave the legacy-variable allowlist",
		).not.toContain("src/features/house/house.css");
		expect(
			variableBlock,
			"Migrated camera wall styles should leave the legacy-variable allowlist",
		).not.toContain("src/features/cameras/camera-wall.css");
		expect(
			variableBlock,
			"Migrated local camera layout styles should leave the legacy-variable allowlist",
		).not.toContain("src/features/cameras/local-camera-layout.css");
	});
});

describe("Direction D House and Cameras markup", () => {
	it("renders the house view, room control and whole-home cards", () => {
		// Arrange
		const house = readFileSync("src/features/house/house.html", "utf8");
		const source = readFileSync("src/features/house/house.ts", "utf8");
		// Act
		const usesPrimitives = [
			"hos-card",
			"hos-button",
			"hos-field",
			"hos-status-message",
			"hos-icon",
		].every((tag) => house.includes(tag));
		// Assert
		expect(
			usesPrimitives,
			"House should be built from the shared Soft Violet primitives",
		).toBe(true);
		expect(source, "House should import the shared UI primitives").toContain(
			"shared/ui/",
		);
		expect(house, "House should keep its primary heading").toContain(
			">3D house<",
		);
		expect(
			house,
			"The House heading should stay outside renderer conditionals",
		).toMatch(/<h1 id="house-title">3D house<\/h1>/);
		expect(
			source,
			"House should expose a ready signal that does not depend on WebGL",
		).toContain('"data-ready": "true"');
		expect(house, "The scene should sit in a House view card").toContain(
			"House view",
		);
		expect(house, "Room controls should stay grouped").toContain(
			"Room control",
		);
		expect(house, "Whole-home scenes should stay grouped").toContain(
			"Whole home",
		);
		expect(house, "Overview should keep its accessible name").toContain(
			"Overview",
		);
		expect(house, "Top view should keep its accessible name").toContain(
			"Top view",
		);
		expect(house, "Walk should keep its accessible name").toContain("Walk");
		expect(house, "The 2D plan fallback should stay available").toContain(
			"2D plan",
		);
		expect(house, "Labels should keep their accessible name").toContain(
			"Labels",
		);
		expect(
			house,
			"The house has no profile owners, so no profile name belongs in the template",
		).not.toMatch(PROFILE_NAME);
	});

	it("groups room controls, labels brightness and marks Fan without colour alone", () => {
		// Arrange
		const house = readFileSync("src/features/house/house.html", "utf8");
		const styles = readFileSync("src/features/house/house.css", "utf8");
		// Act
		const brightnessLabel = /Brightness \{\{ level\(\) \}\}%/.test(house);
		const valueText = house.includes("aria-valuetext");
		const fanCue =
			house.includes('name="check"') && house.includes("state().fan");
		const actionGrid = house.includes('class="actions"');
		// Assert
		expect(
			brightnessLabel,
			"The brightness label should include the current percentage",
		).toBe(true);
		expect(
			valueText,
			"The brightness slider should expose aria-valuetext",
		).toBe(true);
		expect(
			house,
			"The loose unlabelled percentage should leave the Light row",
		).not.toMatch(/data-testid="room-level">\{\{ level\(\) \}\}%<\/strong>/);
		expect(fanCue, "Fan should show a check icon when it is pressed").toBe(
			true,
		);
		expect(
			actionGrid,
			"Shade, fan and garage actions should sit in a wrap grid",
		).toBe(true);
		expect(
			styles,
			"The right column should stack cards from the top",
		).toContain("align-content: start");
		expect(
			styles,
			"The simulated-controls note should read as a muted footnote",
		).toContain(".footnote");
	});

	it("renders camera tiles, the viewer dialog and local arrange tools", () => {
		// Arrange
		const wall = readFileSync("src/features/cameras/camera-wall.html", "utf8");
		const wallSource = readFileSync(
			"src/features/cameras/camera-wall.ts",
			"utf8",
		);
		const local = readFileSync(
			"src/features/cameras/local-camera-wall.html",
			"utf8",
		);
		const localSource = readFileSync(
			"src/features/cameras/local-camera-wall.ts",
			"utf8",
		);
		const tile = readFileSync(
			"src/features/cameras/local-camera-tile.html",
			"utf8",
		);
		// Act
		const wallPrimitives = ["hos-card", "hos-button", "hos-dialog"].every(
			(tag) => wall.includes(tag),
		);
		const localPrimitives = ["hos-button", "hos-status-message"].every((tag) =>
			local.includes(tag),
		);
		// Assert
		expect(
			wallPrimitives,
			"The Development camera wall should use shared Soft Violet primitives",
		).toBe(true);
		expect(
			wallSource,
			"The camera wall should import the shared UI primitives",
		).toContain("shared/ui/");
		expect(wall, "Cameras should keep its primary heading").toContain(
			">Cameras<",
		);
		expect(wall, "Each tile should keep an Open action").toContain(
			"'Open ' + camera.name",
		);
		expect(wall, "Each camera tile should show a status chip").toContain(
			"status-chip",
		);
		expect(wall, "Each camera tile should show a last-updated time").toContain(
			"updatedLabel",
		);
		expect(
			wallSource,
			"The Development wall should include a simulated offline camera",
		).toContain("offline");
		expect(
			readFileSync("src/features/cameras/camera-wall.css", "utf8"),
			"Desktop camera tiles should use three columns at 1600 px",
		).toContain("repeat(3, minmax(0, 1fr))");
		expect(wall, "The viewer should keep Retry live preview").toContain(
			"Retry live preview",
		);
		expect(
			localPrimitives,
			"The Local camera wall should use shared Soft Violet primitives",
		).toBe(true);
		expect(
			localSource,
			"The Local camera wall should import the shared UI primitives",
		).toContain("shared/ui/");
		expect(local, "Arrange cameras should stay available").toContain(
			"Arrange cameras",
		);
		expect(local, "Reset camera layout should stay available").toContain(
			"Reset camera layout",
		);
		expect(local, "Earlier should keep its accessible name").toContain(
			"'Move ' + tile.camera.name + ' earlier'",
		);
		expect(local, "Later should keep its accessible name").toContain(
			"'Move ' + tile.camera.name + ' later'",
		);
		expect(
			local,
			"The empty Local wall should keep the Settings recovery link",
		).toContain("Open Home Assistant Settings");
		expect(tile, "Watch live should stay on live cameras").toContain(
			"Watch live",
		);
		expect(tile, "Watch image stream should stay on image cameras").toContain(
			"Watch image stream",
		);
		expect(tile, "Close camera should stay available while watching").toContain(
			"Close camera",
		);
		expect(tile, "Retry live should stay available after a fallback").toContain(
			"Retry live",
		);
	});
});
