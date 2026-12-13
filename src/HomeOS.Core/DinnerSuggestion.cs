namespace HomeOS.Core;

/// <summary>Chooses dinner suggestions from the household cookbook.</summary>
public static class DinnerSuggestion
{
    /// <summary>Prefers recipes that are not already planned this week, then favorites.</summary>
    /// <param name="recipes">Saved recipes in cookbook order.</param>
    /// <param name="planned">Dinner names already planned during the displayed week.</param>
    /// <param name="current">The dinner currently shown in the planner, which is not suggested again.</param>
    public static IReadOnlyList<string> Choices(
        IReadOnlyList<(string Name, bool Favorite)> recipes,
        IReadOnlySet<string> planned,
        string? current)
    {
        (string Name, bool Favorite)[] pool = recipes.Where(recipe => !string.Equals(recipe.Name, current, StringComparison.OrdinalIgnoreCase)).ToArray();
        (string Name, bool Favorite)[] fresh = pool.Where(recipe => !planned.Contains(recipe.Name)).ToArray();
        (string Name, bool Favorite)[] options = fresh.Length > 0 ? fresh : pool;
        (string Name, bool Favorite)[] favorites = options.Where(recipe => recipe.Favorite).ToArray();
        (string Name, bool Favorite)[] choices = favorites.Length > 0 ? favorites : options;
        return choices.Select(recipe => recipe.Name).ToArray();
    }
}
