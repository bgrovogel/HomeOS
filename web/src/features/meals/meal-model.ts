export type Recipe = Readonly<{
	name: string;
	serves: number;
	ingredients: string;
	method: string;
	photo: string | null;
	favorite: boolean;
}>;

export type PlannedMeal = Readonly<{
	day: string;
	name: string;
	portions: number | null;
}>;

export type Cookbook = Readonly<{
	recipes: readonly Recipe[];
	meals: readonly PlannedMeal[];
}>;

export function filterRecipes(
	recipes: readonly Recipe[],
	query: string,
	favoritesOnly: boolean,
): Recipe[] {
	const text = query.trim().toLowerCase();
	return recipes.filter((recipe) => {
		if (favoritesOnly && !recipe.favorite) return false;
		if (!text) return true;
		return `${recipe.name} ${recipe.ingredients}`.toLowerCase().includes(text);
	});
}

export function shiftDay(day: string, amount: number): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
	if (!match) return day;
	const current = new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
	);
	current.setUTCDate(current.getUTCDate() + amount);
	return current.toISOString().slice(0, 10);
}

export function saveRecipe(
	cookbook: Cookbook,
	original: string | null,
	recipe: Recipe,
): Cookbook | "duplicate" {
	const folded = (name: string) => name.toLowerCase();
	if (
		cookbook.recipes.some(
			(item) =>
				folded(item.name) === folded(recipe.name) &&
				(original === null || folded(item.name) !== folded(original)),
		)
	)
		return "duplicate";
	const recipes =
		original === null
			? [...cookbook.recipes, recipe]
			: cookbook.recipes.map((item) =>
					item.name === original ? recipe : item,
				);
	const meals =
		original && original !== recipe.name
			? cookbook.meals.map((meal) =>
					meal.name === original ? { ...meal, name: recipe.name } : meal,
				)
			: cookbook.meals;
	return { recipes, meals };
}

export function removeRecipe(cookbook: Cookbook, name: string): Cookbook {
	return {
		...cookbook,
		recipes: cookbook.recipes.filter((recipe) => recipe.name !== name),
	};
}

export function planDinner(
	meals: readonly PlannedMeal[],
	day: string,
	name: string,
	portions: number | null,
): PlannedMeal[] {
	const kept = meals.filter((meal) => meal.day !== day);
	const trimmed = name.trim();
	if (!trimmed) return kept;
	return [...kept, { day, name: trimmed, portions }];
}

export function reviewNote(nights: number, missing: readonly string[]): string {
	const base = nights
		? `${nights} planned recipe nights. Uncheck anything you have. Repeated ingredients appear once. Adjust quantities as needed.`
		: "Plan a dinner from your cookbook to generate groceries.";
	const extra = missing.length
		? ` No ingredient list for ${missing.join(", ")}.`
		: "";
	return base + extra;
}
