using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class DinnerSuggestionTests
{
    private static readonly (string Name, bool Favorite)[] Cookbook =
    [
        ("Pasta", true),
        ("Salad", true),
        ("Soup", false),
    ];

    [Test]
    public void PrefersAFavoriteThatIsNotAlreadyPlanned()
    {
        // Arrange
        var planned = new HashSet<string>(StringComparer.Ordinal) { "Pasta" };

        // Act
        IReadOnlyList<string> choices = DinnerSuggestion.Choices(Cookbook, planned, null);

        // Assert
        Assert.That(string.Join(", ", choices), Is.EqualTo("Salad"), "Suggestions should prefer an unplanned favorite.");
    }

    [Test]
    public void FallsBackToAFavoriteWhenEveryOtherDishIsPlanned()
    {
        // Arrange
        (string Name, bool Favorite)[] recipes = [("Pasta", true), ("Salad", false), ("Soup", false)];
        var planned = new HashSet<string>(StringComparer.Ordinal) { "Pasta", "Salad", "Soup" };

        // Act
        IReadOnlyList<string> choices = DinnerSuggestion.Choices(recipes, planned, "Soup");

        // Assert
        Assert.That(string.Join(", ", choices), Is.EqualTo("Pasta"), "A fully planned week should still prefer favorites other than the current dinner.");
    }

    [Test]
    public void UsesAnyRemainingRecipeWhenNoneAreFavorites()
    {
        // Arrange
        (string Name, bool Favorite)[] recipes = [("Soup", false), ("Stew", false)];
        var planned = new HashSet<string>(StringComparer.Ordinal);

        // Act
        IReadOnlyList<string> choices = DinnerSuggestion.Choices(recipes, planned, "Soup");

        // Assert
        Assert.That(string.Join(", ", choices), Is.EqualTo("Stew"), "Suggestions should continue when the household has not starred a recipe.");
    }

    [Test]
    public void AsksForMoreRecipesWhenTheCurrentDinnerIsTheOnlyChoice()
    {
        // Arrange
        (string Name, bool Favorite)[] recipes = [("Soup", true)];
        var planned = new HashSet<string>(StringComparer.Ordinal) { "Soup" };

        // Act
        IReadOnlyList<string> choices = DinnerSuggestion.Choices(recipes, planned, "Soup");

        // Assert
        Assert.That(choices, Is.Empty, "The dinner already shown should not be suggested as its own replacement.");
    }
}
