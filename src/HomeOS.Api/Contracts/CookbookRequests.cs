namespace HomeOS.Api.Contracts;

internal sealed record CookbookRequest(
    RecipeRequest[]? Recipes,
    MealRequest[]? Meals,
    GroceryAdditionRequest? AddToGroceries);

internal sealed record RecipeRequest(
    string? Name,
    int Serves,
    string? Ingredients,
    string? Method,
    string? Photo,
    bool Favorite);

internal sealed record MealRequest(string? Day, string? Name, int? Portions);

internal sealed record GroceryAdditionRequest(string? Revision, string[]? Names, string? Recipe, string? Day);

internal sealed record ScaleRequest(string? Ingredients, int Serves, int Portions);
