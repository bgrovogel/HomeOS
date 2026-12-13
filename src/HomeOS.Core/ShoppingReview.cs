namespace HomeOS.Core;

/// <summary>Collects a seven-day shopping list from planned dinners.</summary>
public static class ShoppingReview
{
    /// <summary>Scales each planned recipe and counts identical ingredient lines once.</summary>
    /// <param name="recipes">Saved recipes addressed by name.</param>
    /// <param name="dinners">Planned dinners. A null portion keeps the recipe's original quantities.</param>
    public static ShoppingList Collect(
        IReadOnlyList<(string Name, int Serves, string Ingredients)> recipes,
        IReadOnlyList<(string Day, string Meal, int? Portions)> dinners)
    {
        var lines = new Dictionary<string, ShoppingLine>(StringComparer.OrdinalIgnoreCase);
        var missing = new List<string>();
        int nights = 0;
        foreach ((string _, string meal, int? portions) in dinners)
        {
            if (!CountDinner(recipes, lines, missing, meal, portions ?? 0)) continue;
            nights++;
        }

        return new ShoppingList(lines.Values.ToArray(), missing, nights);
    }

    private static bool CountDinner(
        IReadOnlyList<(string Name, int Serves, string Ingredients)> recipes,
        Dictionary<string, ShoppingLine> lines,
        List<string> missing,
        string meal,
        int portions)
    {
        if (meal.Length == 0) return false;
        (string Name, int Serves, string Ingredients) recipe = recipes.FirstOrDefault(item =>
            string.Equals(item.Name, meal, StringComparison.OrdinalIgnoreCase));
        if (recipe.Name is null)
        {
            if (!missing.Contains(meal)) missing.Add(meal);
            return false;
        }

        foreach (string line in IngredientScale.Lines(recipe.Ingredients, recipe.Serves, portions))
            AddLine(lines, line.Trim());
        return true;
    }

    private static void AddLine(Dictionary<string, ShoppingLine> lines, string name)
    {
        if (name.Length == 0) return;
        if (!lines.TryGetValue(name, out ShoppingLine? existing))
        {
            lines[name] = new ShoppingLine(name, 1);
            return;
        }

        lines[name] = existing with { Uses = existing.Uses + 1 };
    }
}
