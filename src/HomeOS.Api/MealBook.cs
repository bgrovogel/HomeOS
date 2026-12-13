using HomeOS.Api.Contracts;
using HomeOS.Core;
using Microsoft.Data.Sqlite;

namespace HomeOS.Api;

internal sealed class MealBook(HostingProfile profile)
{
    internal IResult Read(HttpContext context)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        var sections = new HouseholdSections(connection, profile.Household);
        Stamp(context, sections, null);
        return Results.Ok(CookbookRules.Read(sections));
    }

    internal IResult Replace(CookbookRequest? draft, HttpContext context)
    {
        string expected = context.Request.Headers.IfMatch.ToString();
        if (expected.Length == 0) return Results.StatusCode(428);
        if (!CookbookRules.TryNormalize(draft, out NormalizedCookbook? cookbook, out string title) || cookbook is null)
            return Results.Problem(statusCode: 400, title: title);

        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        (long recipes, long meals, long portions) = Revisions(sections, transaction);
        if (expected != Tag(recipes, meals, portions))
            return Results.Problem(statusCode: 412, title: "Plans changed. Close and reopen this dinner.");

        string? groceryTag = null;
        if (cookbook.Addition is { } addition)
        {
            (GroceryWriteStatus status, string? tag) = GroceryList.TryAdd(sections, transaction, addition);
            if (status == GroceryWriteStatus.Conflict)
                return Results.Problem(statusCode: 412, title: "List changed. Reopen the review to refresh it.");
            if (status != GroceryWriteStatus.Saved)
                return Results.Problem(statusCode: 400, title: "Use unique grocery names of up to 240 characters.");
            groceryTag = tag;
        }

        sections.SaveOwnedSection("recipes", cookbook.RecipesJson, transaction);
        sections.SaveOwnedSection("meals", cookbook.MealsJson, transaction);
        sections.SaveOwnedSection("portions", cookbook.PortionsJson, transaction);
        transaction.Commit();
        context.Response.Headers.ETag = Tag(recipes + 1, meals + 1, portions + 1);
        if (groceryTag is not null) context.Response.Headers["X-Grocery-Revision"] = groceryTag;
        return Results.NoContent();
    }

    internal IResult Suggest(string? start, string? current, HttpContext context)
    {
        if (!TryWeek(start, out DateOnly[] days))
            return Results.Problem(statusCode: 400, title: "Choose a valid meal date.");
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        var sections = new HouseholdSections(connection, profile.Household);
        Stamp(context, sections, null);
        CookbookResponse cookbook = CookbookRules.Read(sections);
        var planned = new HashSet<string>(WeekMeals(cookbook, days), StringComparer.OrdinalIgnoreCase);
        (string Name, bool Favorite)[] recipes = cookbook.Recipes.Select(recipe => (recipe.Name, recipe.Favorite)).ToArray();
        string[] choices = DinnerSuggestion.Choices(recipes, planned, string.IsNullOrWhiteSpace(current) ? null : current.Trim()).ToArray();
        return Results.Ok(new SuggestionResponse(choices));
    }

    internal IResult Review(string? start, HttpContext context)
    {
        if (!TryWeek(start, out DateOnly[] days))
            return Results.Problem(statusCode: 400, title: "Choose a valid meal date.");
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        var sections = new HouseholdSections(connection, profile.Household);
        Stamp(context, sections, null);
        CookbookResponse cookbook = CookbookRules.Read(sections);
        (string Day, string Meal, int? Portions)[] dinners = days.Select(day => Dinner(cookbook, day)).ToArray();
        (string Name, int Serves, string Ingredients)[] recipes = cookbook.Recipes
            .Select(recipe => (recipe.Name, recipe.Serves, recipe.Ingredients)).ToArray();
        ShoppingList review = ShoppingReview.Collect(recipes, dinners);
        var listed = new HashSet<string>(OpenGroceries(sections), StringComparer.OrdinalIgnoreCase);
        ShoppingLineResponse[] lines = review.Lines
            .Select(line => new ShoppingLineResponse(line.Name, line.Uses, listed.Contains(line.Name))).ToArray();
        return Results.Ok(new ShoppingResponse(review.Nights, review.Missing.ToArray(), lines));
    }

    internal static IResult Scale(ScaleRequest? request, HttpContext context)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (request?.Ingredients is null || request.Serves is < 1 or > 100 || request.Portions is < 1 or > 100)
            return Results.Problem(statusCode: 400, title: "Choose a serving count from 1 to 100.");
        if (request.Ingredients.Length > CookbookRules.StorageLimit)
            return Results.Problem(statusCode: 400, title: "The ingredient list is too long to preview.");
        string[] lines = IngredientScale.Lines(request.Ingredients, request.Serves, request.Portions).ToArray();
        return Results.Ok(new ScaleResponse(lines));
    }

    private static (string Day, string Meal, int? Portions) Dinner(CookbookResponse cookbook, DateOnly day)
    {
        string key = day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        MealResponse? meal = cookbook.Meals.FirstOrDefault(item => item.Day == key);
        return (key, meal?.Name ?? "", meal?.Portions);
    }

    private static IEnumerable<string> WeekMeals(CookbookResponse cookbook, DateOnly[] days)
    {
        foreach (DateOnly day in days)
        {
            (_, string meal, _) = Dinner(cookbook, day);
            if (meal.Length > 0) yield return meal;
        }
    }

    private static IEnumerable<string> OpenGroceries(HouseholdSections sections) =>
        ChoreAgenda.Read<GroceryItem>(sections.Read("items")).Where(item => !item.Done).Select(item => item.Name);

    private static void Stamp(HttpContext context, HouseholdSections sections, SqliteTransaction? transaction)
    {
        (long recipes, long meals, long portions) = Revisions(sections, transaction);
        long groceries = sections.Read("items", transaction)?.Revision ?? 0;
        context.Response.Headers.ETag = Tag(recipes, meals, portions);
        context.Response.Headers["X-Grocery-Revision"] = $"\"items-{groceries}\"";
        context.Response.Headers.CacheControl = "no-store";
    }

    private static (long Recipes, long Meals, long Portions) Revisions(HouseholdSections sections, SqliteTransaction? transaction) =>
        (sections.Read("recipes", transaction)?.Revision ?? 0,
            sections.Read("meals", transaction)?.Revision ?? 0,
            sections.Read("portions", transaction)?.Revision ?? 0);

    private static string Tag(long recipes, long meals, long portions) => $"\"cookbook-{recipes}-{meals}-{portions}\"";

    private static bool TryWeek(string? start, out DateOnly[] days)
    {
        days = [];
        if (!DateOnly.TryParseExact(start, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out DateOnly day))
            return false;
        try
        {
            days = Enumerable.Range(0, 7).Select(day.AddDays).ToArray();
            return true;
        }
        catch (ArgumentOutOfRangeException)
        {
            return false;
        }
    }
}
