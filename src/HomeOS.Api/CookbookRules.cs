using HomeOS.Api.Contracts;
using HomeOS.Core;
using Microsoft.Data.Sqlite;
using System.Globalization;
using System.Text.Json;

namespace HomeOS.Api;

internal static class CookbookRules
{
    internal const int StorageLimit = 1_800_000;

    internal static bool TryNormalize(CookbookRequest? draft, out NormalizedCookbook? cookbook, out string title)
    {
        cookbook = null;
        title = "Check the recipe name, servings, ingredients and photo.";
        if (draft?.Recipes is null || draft.Meals is null || draft.Recipes.Length > 500 || draft.Meals.Length > 366) return false;
        if (!TryRecipes(draft.Recipes, out RecipeResponse[] recipes, out string recipesJson, ref title)) return false;
        if (!TryMeals(draft.Meals, recipes, out MealResponse[] meals, out string mealsJson, out string portionsJson)) return false;
        if ((long)recipesJson.Length + mealsJson.Length + portionsJson.Length > StorageLimit)
        {
            title = "Household storage is nearly full. Remove a recipe photo before saving.";
            return false;
        }

        if (!TryAddition(draft.AddToGroceries, recipes, meals, out GroceryAddition? addition, ref title)) return false;
        cookbook = new NormalizedCookbook(recipes, meals, recipesJson, mealsJson, portionsJson, addition);
        return true;
    }

    internal static CookbookResponse Read(HouseholdSections sections, SqliteTransaction? transaction = null) =>
        new(ReadRecipes(sections.Read("recipes", transaction)?.Payload), ReadMeals(sections, transaction));

    private static bool TryRecipes(RecipeRequest[] requests, out RecipeResponse[] recipes, out string json, ref string title)
    {
        recipes = [];
        json = "[]";
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var parsed = new List<RecipeResponse>(requests.Length);
        foreach (RecipeRequest request in requests)
        {
            if (!TryRecipe(request, out RecipeResponse? recipe, ref title)) return false;
            if (!names.Add(recipe!.Name))
            {
                title = "Choose a different recipe name.";
                return false;
            }

            parsed.Add(recipe);
        }

        recipes = parsed.ToArray();
        json = JsonSerializer.Serialize(recipes.Select(Stored).ToArray(), JsonSerializerOptions.Web);
        return true;
    }

    private static bool TryRecipe(RecipeRequest request, out RecipeResponse? recipe, ref string title)
    {
        recipe = null;
        string name = request.Name?.Trim() ?? "";
        if (!ValidName(name) || request.Serves is < 1 or > 100) return false;
        if (!Paragraph(request.Ingredients, out string ingredients) || !Paragraph(request.Method, out string method)) return false;
        if (!Photo(request.Photo, out string? photo, ref title)) return false;
        recipe = new RecipeResponse(name, request.Serves, ingredients, method, photo, request.Favorite);
        return true;
    }

    private static bool TryMeals(
        MealRequest[] requests,
        RecipeResponse[] recipes,
        out MealResponse[] meals,
        out string mealsJson,
        out string portionsJson)
    {
        meals = [];
        mealsJson = "{}";
        portionsJson = "{}";
        var recipeNames = recipes.Select(recipe => recipe.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var days = new HashSet<string>(StringComparer.Ordinal);
        var parsed = new List<MealResponse>(requests.Length);
        foreach (MealRequest request in requests)
        {
            if (!TryMeal(request, recipeNames, out MealResponse? meal) || !days.Add(meal!.Day)) return false;
            parsed.Add(meal);
        }

        meals = parsed.ToArray();
        mealsJson = JsonSerializer.Serialize(meals.ToDictionary(meal => meal.Day, meal => meal.Name));
        portionsJson = JsonSerializer.Serialize(meals.Where(meal => meal.Portions is not null)
            .ToDictionary(meal => meal.Day, meal => meal.Portions!.Value));
        return true;
    }

    private static bool TryMeal(MealRequest request, HashSet<string> recipeNames, out MealResponse? meal)
    {
        meal = null;
        if (!DateOnly.TryParseExact(request.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            return false;
        string name = request.Name?.Trim() ?? "";
        if (!ValidName(name)) return false;
        int? portions = request.Portions;
        if (recipeNames.Contains(name))
        {
            if (portions is < 1 or > 100) return false;
        }
        else portions = null;

        meal = new MealResponse(request.Day!, name, portions);
        return true;
    }

    private static bool TryAddition(
        GroceryAdditionRequest? request,
        RecipeResponse[] recipes,
        MealResponse[] meals,
        out GroceryAddition? addition,
        ref string title)
    {
        addition = null;
        if (request is null) return true;
        if (string.IsNullOrEmpty(request.Revision) || (request.Names is not null && request.Recipe is not null)) return false;
        if (request.Recipe is not null) return FromRecipe(request, recipes, meals, out addition);
        if (request.Names is not { Length: > 0 } names || !names.Any(name => name.Trim().Length > 0))
        {
            title = "Select at least one ingredient.";
            return false;
        }

        if (!GroceryList.Acceptable(names)) return false;
        addition = new GroceryAddition(request.Revision, names);
        return true;
    }

    private static bool FromRecipe(
        GroceryAdditionRequest request,
        RecipeResponse[] recipes,
        MealResponse[] meals,
        out GroceryAddition? addition)
    {
        addition = null;
        RecipeResponse? recipe = recipes.FirstOrDefault(item => string.Equals(item.Name, request.Recipe, StringComparison.OrdinalIgnoreCase));
        if (recipe is null || !DateOnly.TryParseExact(request.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            return false;
        MealResponse? meal = meals.FirstOrDefault(item => item.Day == request.Day && string.Equals(item.Name, recipe.Name, StringComparison.OrdinalIgnoreCase));
        string[] lines = IngredientScale.Lines(recipe.Ingredients, recipe.Serves, meal?.Portions ?? 0)
            .Select(line => line.Trim())
            .Where(line => line.Length > 0)
            .ToArray();
        if (lines.Length == 0 || !GroceryList.Acceptable(lines)) return lines.Length == 0;
        addition = new GroceryAddition(request.Revision!, lines);
        return true;
    }

    private static StoredRecipe Stored(RecipeResponse recipe) => new()
    {
        Name = recipe.Name,
        Serves = recipe.Serves,
        Ingredients = recipe.Ingredients,
        Method = recipe.Method,
        Photo = recipe.Photo,
        Star = recipe.Favorite ? "yes" : "",
    };

    private static bool ValidName(string name) =>
        name.Length is > 0 and <= 200 && name.All(character => !char.IsControl(character));

    private static bool Paragraph(string? value, out string text)
    {
        text = value?.Trim() ?? "";
        return text.Length is > 0 and <= StorageLimit
            && text.All(character => character is '\n' or '\r' or '\t' || !char.IsControl(character));
    }

    private static bool Photo(string? value, out string? photo, ref string title)
    {
        photo = string.IsNullOrEmpty(value) ? null : value;
        if (photo is null || ProfilePhoto.Decode(photo) is not null) return true;
        title = "Use a small JPEG photo.";
        return false;
    }

    private static RecipeResponse[] ReadRecipes(string? payload)
    {
        if (string.IsNullOrWhiteSpace(payload)) return [];
        StoredRecipe[] stored = JsonSerializer.Deserialize<StoredRecipe[]>(payload, JsonSerializerOptions.Web) ?? [];
        return stored.Where(recipe => !string.IsNullOrWhiteSpace(recipe.Name)).Select(ToResponse).ToArray();
    }

    private static RecipeResponse ToResponse(StoredRecipe recipe)
    {
        int serves = recipe.Serves is >= 1 and <= 100 ? recipe.Serves : 4;
        return new RecipeResponse(
            recipe.Name!.Trim(),
            serves,
            recipe.Ingredients ?? "",
            recipe.Method ?? "",
            string.IsNullOrEmpty(recipe.Photo) ? null : recipe.Photo,
            !string.IsNullOrEmpty(recipe.Star));
    }

    private static MealResponse[] ReadMeals(HouseholdSections sections, SqliteTransaction? transaction)
    {
        Dictionary<string, string>? meals = ReadMap<string>(sections.Read("meals", transaction)?.Payload);
        Dictionary<string, int>? portions = ReadMap<int>(sections.Read("portions", transaction)?.Payload);
        if (meals is null) return [];
        return meals.Where(meal => KnownDay(meal.Key) && !string.IsNullOrWhiteSpace(meal.Value))
            .Select(meal => new MealResponse(meal.Key, meal.Value, Portion(portions, meal.Key)))
            .OrderBy(meal => meal.Day, StringComparer.Ordinal)
            .ToArray();
    }

    private static int? Portion(Dictionary<string, int>? portions, string day) =>
        portions is not null && portions.TryGetValue(day, out int quantity) ? quantity : null;

    private static bool KnownDay(string day) =>
        DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    private static Dictionary<string, TValue>? ReadMap<TValue>(string? payload) =>
        string.IsNullOrWhiteSpace(payload) ? null : JsonSerializer.Deserialize<Dictionary<string, TValue>>(payload, JsonSerializerOptions.Web);
}
