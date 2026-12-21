import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PROFILE_NAME = /\b(Alex|Sam|Riley|Casey|Family)\b/;
const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const LEGACY_THEME_VARIABLE =
	/var\(\s*--(?:page|text|muted|accent|button|button-text|secondary|surface|border|error)\b/;
const MIGRATED_STYLES = [
	"src/features/meals/meals.css",
	"src/features/groceries/groceries.css",
] as const;

describe("migrated Meals and Lists stylesheets", () => {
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

	it("paints dinner pills and checked groceries with Soft Violet tokens", () => {
		// Arrange
		const meals = readFileSync("src/features/meals/meals.css", "utf8");
		const lists = readFileSync("src/features/groceries/groceries.css", "utf8");
		// Act
		const phoneRule = meals.indexOf("@media (min-width: 900px)");
		const singleColumn = meals.indexOf("grid-template-columns: minmax(0, 1fr)");
		// Assert
		expect(
			meals,
			"Selected and resting dinner pills should use the soft accent surface",
		).toContain("--hos-accent-soft");
		expect(
			meals,
			"The selected dinner day should use the strong border token",
		).toContain("--hos-border-strong");
		expect(lists, "A checked grocery should use the success token").toContain(
			"--hos-success",
		);
		expect(
			lists,
			"A checked grocery name should keep its strikethrough",
		).toContain("line-through");
		expect(
			singleColumn,
			"Phone layout should be the single-column base rule",
		).toBeGreaterThanOrEqual(0);
		expect(
			phoneRule,
			"Wider meal columns should be added only after the phone base rule",
		).toBeGreaterThan(singleColumn);
		expect(
			lists,
			"Grocery names should wrap instead of chopping in a narrow column",
		).toContain("overflow-wrap: anywhere");
	});

	it("drops migrated Meals and Lists files from the shrinking allowlists", () => {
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
			"Migrated meals and lists stylesheets should leave the raw-colour allowlist",
		).not.toMatch(/meals\/meals\.css|groceries\/groceries\.css/);
		expect(
			variableBlock,
			"Migrated meals and lists stylesheets should leave the legacy-variable allowlist",
		).not.toContain("src/features/meals/meals.css");
		expect(
			variableBlock,
			"Migrated grocery styles should stay off the legacy-variable allowlist",
		).not.toContain("src/features/groceries/groceries.css");
	});
});

describe("Direction D Meals and Lists markup", () => {
	it("renders the week plan, dinner panel, shopping review and recipe dialogs", () => {
		// Arrange
		const meals = readFileSync("src/features/meals/meals.html", "utf8");
		const source = readFileSync("src/features/meals/meals.ts", "utf8");
		// Act
		const usesPrimitives = [
			"hos-card",
			"hos-button",
			"hos-chip",
			"hos-field",
			"hos-dialog",
			"hos-status-message",
			"hos-icon",
		].every((tag) => meals.includes(tag));
		// Assert
		expect(
			usesPrimitives,
			"Meals should be built from the shared Soft Violet primitives",
		).toBe(true);
		expect(source, "Meals should import the shared UI primitives").toContain(
			"shared/ui/",
		);
		expect(meals, "Meals should keep its primary heading").toContain(">Meals<");
		expect(meals, "The week should sit in a planner layout").toContain(
			"data-meal-planner",
		);
		expect(meals, "The week plan should be its own card").toContain(
			"Week plan",
		);
		expect(
			meals,
			"Plan dinner should stay available beside the week",
		).toContain("Plan dinner");
		expect(meals, "Shopping review should stay on the meals screen").toContain(
			"Shopping review",
		);
		expect(meals, "Week navigation should keep its accessible name").toContain(
			"Previous seven days",
		);
		expect(meals, "Next week should keep its accessible name").toContain(
			"Next seven days",
		);
		expect(
			meals,
			"Review shopping list should keep its accessible name",
		).toContain("Review shopping list");
		expect(meals, "Recipe actions should keep label-in-name buttons").toContain(
			"'Plan dinner: ' + recipe.name",
		);
		expect(meals).toContain("'Add ingredients: ' + recipe.name");
		expect(meals).toContain("'Edit ' + recipe.name");
		expect(meals).toContain("'Delete ' + recipe.name");
		expect(
			meals,
			"Meals and lists do not assign dinners to profiles, so no profile name belongs in the template",
		).not.toMatch(PROFILE_NAME);
	});

	it("renders Groceries and lists with the add row, action pills and item controls", () => {
		// Arrange
		const lists = readFileSync("src/features/groceries/groceries.html", "utf8");
		const source = readFileSync("src/features/groceries/groceries.ts", "utf8");
		// Act
		const usesPrimitives = [
			"hos-card",
			"hos-button",
			"hos-field",
			"hos-dialog",
			"hos-status-message",
			"hos-icon",
		].every((tag) => lists.includes(tag));
		// Assert
		expect(
			usesPrimitives,
			"Groceries should be built from the shared Soft Violet primitives",
		).toBe(true);
		expect(
			source,
			"Groceries should import the shared UI primitives",
		).toContain("shared/ui/");
		expect(lists, "The screen heading should read Groceries & lists").toContain(
			"Groceries & lists",
		);
		expect(lists, "The add row should invite an item inline").toContain(
			"Add an item",
		);
		expect(lists, "The primary add action should read + Add").toContain(
			"+ Add",
		);
		expect(
			lists,
			"The add button should keep the Add item accessible name",
		).toContain("Add item");
		expect(lists).toContain("Paste items");
		expect(lists).toContain("Hide checked");
		expect(lists).toContain("Clear checked");
		expect(lists).toContain(">Undo<");
		expect(lists).toContain(">Redo<");
		expect(lists).toContain("Reload groceries");
		expect(lists).toContain("data-list-card");
		expect(lists).toContain("'Purchased ' + item.name");
		expect(lists).toContain("'Edit ' + item.name");
		expect(lists).toContain("'Remove ' + item.name");
		expect(
			lists,
			"The shared grocery list has no profile owner, so no profile name belongs in the template",
		).not.toMatch(PROFILE_NAME);
	});
});
