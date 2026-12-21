import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { personSlotFor } from "./src/shared/ui/person";

const PROFILE_NAME = /\b(Alex|Sam|Riley|Casey|Family)\b/;
const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const MIGRATED_STYLES = [
	"src/features/chores/chores.css",
	"src/features/chores/chore-editor.css",
	"src/features/rewards/rewards.css",
] as const;

describe("person colour slots for chores and rewards profiles", () => {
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
		const choresCss = readFileSync("src/features/chores/chores.css", "utf8");
		const rewardsCss = readFileSync("src/features/rewards/rewards.css", "utf8");
		// Assert
		expect(
			new Set(slots).size,
			"Three profiles plus Family should each receive a distinct person slot",
		).toBe(4);
		expect(
			choresCss,
			"Chores CSS should colour person cards with person-slot tokens",
		).toContain("--hos-person-1-soft");
		expect(
			rewardsCss,
			"Rewards CSS should colour profile pills with person-slot tokens",
		).toContain("--hos-person-1-soft");
		expect(
			choresCss,
			"Chores CSS should not key colours by a household profile name",
		).not.toMatch(PROFILE_NAME);
		expect(
			rewardsCss,
			"Rewards CSS should not key colours by a household profile name",
		).not.toMatch(PROFILE_NAME);
	});
});

describe("migrated Chores and Rewards stylesheets", () => {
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

	it("drops migrated Chores and Rewards files from the shrinking allowlists", () => {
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
			"Migrated chores and rewards stylesheets should leave the raw-colour allowlist",
		).not.toMatch(/chores\/(chores|chore-editor)\.css|rewards\/rewards\.css/);
		expect(
			variableBlock,
			"Migrated chores and rewards stylesheets should leave the legacy-variable allowlist",
		).not.toMatch(/chores\/(chores|chore-editor)\.css|rewards\/rewards\.css/);
	});
});

describe("Direction D Chores and Rewards markup", () => {
	it("renders per-person chore cards with shared UI primitives", () => {
		// Arrange
		const chores = readFileSync("src/features/chores/chores.html", "utf8");
		const editor = readFileSync(
			"src/features/chores/chore-editor.html",
			"utf8",
		);
		const choresSource = readFileSync("src/features/chores/chores.ts", "utf8");
		const editorSource = readFileSync(
			"src/features/chores/chore-editor.ts",
			"utf8",
		);
		// Act
		const usesCards =
			chores.includes("hos-card") && chores.includes("hos-avatar");
		const usesChips =
			chores.includes("hos-chip") || chores.includes("person-chip");
		const usesPrimitives =
			choresSource.includes("shared/ui/") &&
			editorSource.includes("shared/ui/") &&
			editor.includes("hos-");
		const groupsPeople = /person-card|data-person/.test(chores);
		// Assert
		expect(
			usesCards,
			"Chores should show person cards with shared avatars",
		).toBe(true);
		expect(
			usesChips,
			"Chores should filter people with Direction D chips",
		).toBe(true);
		expect(
			usesPrimitives,
			"Chores and the chore library should use shared UI primitives",
		).toBe(true);
		expect(
			groupsPeople,
			"Chores should group the schedule into per-person cards",
		).toBe(true);
		expect(
			choresSource,
			"Chores should map profiles onto person slots",
		).toContain("personSlotFor");
	});

	it("renders reward catalog, history and profile pills with shared UI primitives", () => {
		// Arrange
		const rewards = readFileSync("src/features/rewards/rewards.html", "utf8");
		const rewardsSource = readFileSync(
			"src/features/rewards/rewards.ts",
			"utf8",
		);
		// Act
		const usesCards = rewards.includes("hos-card");
		const usesAvatars = rewards.includes("hos-avatar");
		const usesChips =
			rewards.includes("hos-chip") || rewards.includes("person-chip");
		const usesDialog = rewards.includes("hos-dialog");
		// Assert
		expect(
			usesCards,
			"Rewards should present the catalog and history in shared cards",
		).toBe(true);
		expect(
			usesAvatars,
			"Rewards should show person-slot avatars on profile pills and history",
		).toBe(true);
		expect(
			usesChips,
			"Rewards should select profiles with Direction D pills",
		).toBe(true);
		expect(
			usesDialog,
			"Rewards add, edit and confirm flows should use the shared dialog",
		).toBe(true);
		expect(
			rewardsSource,
			"Rewards should map profiles onto person slots",
		).toContain("personSlotFor");
		expect(rewardsSource, "Rewards should use shared UI primitives").toContain(
			"shared/ui/",
		);
	});
});
