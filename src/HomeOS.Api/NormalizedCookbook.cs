using HomeOS.Api.Contracts;

namespace HomeOS.Api;

internal sealed record NormalizedCookbook(
    RecipeResponse[] Recipes,
    MealResponse[] Meals,
    string RecipesJson,
    string MealsJson,
    string PortionsJson,
    GroceryAddition? Addition);
