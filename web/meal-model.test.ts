import { expect, test } from "vitest";
import {
	filterRecipes,
	planDinner,
	type Recipe,
	removeRecipe,
	reviewNote,
	saveRecipe,
	shiftDay,
} from "./src/features/meals/meal-model";

const rice: Recipe = {
	name: "Rice",
	serves: 4,
	ingredients: "2 cups rice",
	method: "Simmer",
	photo: null,
	favorite: true,
};
const soup: Recipe = {
	name: "Soup",
	serves: 4,
	ingredients: "2 carrots",
	method: "Cook",
	photo: null,
	favorite: false,
};

test("search and favorites narrow the cookbook without changing it", () => {
	// Arrange
	const recipes = [rice, soup];
	// Act
	const favorites = filterRecipes(recipes, "rice", true);
	const seasoning = filterRecipes(recipes, "carrot", false);
	// Assert
	expect(
		favorites,
		"Favorites search should keep matching starred recipes",
	).toEqual([rice]);
	expect(
		seasoning,
		"Ingredient search should find an unstarred recipe",
	).toEqual([soup]);
	expect(
		recipes,
		"Filtering should leave the saved cookbook unchanged",
	).toHaveLength(2);
});

test("renaming a recipe updates planned dinners and removal keeps the meal name", () => {
	// Arrange
	const cookbook = {
		recipes: [rice],
		meals: [{ day: "2028-02-29", name: "Rice", portions: 6 }],
	};
	// Act
	const renamed = saveRecipe(cookbook, "Rice", { ...rice, name: "Brown rice" });
	const duplicate = saveRecipe(cookbook, null, rice);
	const removed =
		renamed === "duplicate" ? cookbook : removeRecipe(renamed, "Brown rice");
	// Assert
	expect(
		renamed,
		"A renamed recipe should keep its planned dinner",
	).toMatchObject({
		meals: [{ day: "2028-02-29", name: "Brown rice", portions: 6 }],
	});
	expect(duplicate, "Recipe names stay unique").toBe("duplicate");
	expect(
		saveRecipe(cookbook, null, { ...soup, name: "rice" }),
		"Recipe names stay unique regardless of case",
	).toBe("duplicate");
	expect(
		removed.meals,
		"Deleting a recipe should leave the dinner name in place",
	).toEqual([{ day: "2028-02-29", name: "Brown rice", portions: 6 }]);
});

test("planning replaces one day and the review explains missing recipes", () => {
	// Arrange
	const meals = [{ day: "2028-02-29", name: "Rice", portions: 4 }];
	// Act
	const planned = planDinner(meals, "2028-02-29", "Soup", null);
	const cleared = planDinner(planned, "2028-02-29", " ", null);
	const note = reviewNote(1, ["Takeout"]);
	const shifted = shiftDay("2028-02-27", 2);
	// Assert
	expect(planned, "A new dinner should replace the same day").toEqual([
		{ day: "2028-02-29", name: "Soup", portions: null },
	]);
	expect(cleared, "A blank dinner should clear that day").toEqual([]);
	expect(
		note,
		"The review should count nights and name dinners without a recipe",
	).toBe(
		"1 planned recipe nights. Uncheck anything you have. Repeated ingredients appear once. Adjust quantities as needed. No ingredient list for Takeout.",
	);
	expect(shifted, "The meal week should move by calendar days").toBe(
		"2028-02-29",
	);
});
