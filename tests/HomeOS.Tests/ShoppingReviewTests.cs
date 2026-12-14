using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ShoppingReviewTests
{
    [Test]
    public void CountsRepeatedIngredientLinesWithoutCombiningQuantities()
    {
        // Arrange
        (string Name, int Serves, string Ingredients)[] recipes =
        [
            ("Rice", 4, "2 cups rice\n½ cup beans\nsalt"),
            ("Beans", 4, "Salt\n"),
        ];
        (string Day, string Meal, int? Portions)[] dinners =
        [
            ("2028-02-29", "Rice", 6),
            ("2028-03-01", "Rice", null),
            ("2028-03-02", "", null),
            ("2028-03-03", "Takeout", null),
            ("2028-03-04", "Takeout", null),
            ("2028-03-05", "Beans", 4),
            ("2028-03-06", "", null),
        ];

        // Act
        ShoppingList review = ShoppingReview.Collect(recipes, dinners);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(review.Nights, Is.EqualTo(3), "Only dinners that match a saved recipe should be counted.");
            Assert.That(string.Join(", ", review.Missing), Is.EqualTo("Takeout"), "A dinner without a recipe should be named once.");
            Assert.That(review.Lines, Is.EqualTo(new[]
            {
                new ShoppingLine("3 cups rice", 1),
                new ShoppingLine("0.75 cup beans", 1),
                new ShoppingLine("salt", 3),
                new ShoppingLine("2 cups rice", 1),
                new ShoppingLine("½ cup beans", 1),
            }), "Identical lines should be counted once and different quantities should stay separate.");
        }
    }
}
