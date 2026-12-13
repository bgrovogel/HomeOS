namespace HomeOS.Api.Contracts;

internal sealed record CookbookResponse(RecipeResponse[] Recipes, MealResponse[] Meals);

internal sealed record RecipeResponse(
    string Name,
    int Serves,
    string Ingredients,
    string Method,
    string? Photo,
    bool Favorite);

internal sealed record MealResponse(string Day, string Name, int? Portions);

internal sealed record ScaleResponse(string[] Lines);

internal sealed record SuggestionResponse(string[] Choices);

internal sealed record ShoppingResponse(int Nights, string[] Missing, ShoppingLineResponse[] Lines);

internal sealed record ShoppingLineResponse(string Name, int Uses, bool Listed);
