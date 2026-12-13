using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class IngredientScaleTests
{
    [TestCase("2 cups rice\n½ cup beans\n1 1/2 cups stock\nsalt", 4, 6, "3 cups rice|0.75 cup beans|2.25 cups stock|salt")]
    [TestCase("  2 cups ", 4, 4, "  2 cups ")]
    [TestCase("2 cups", 4, 0, "2 cups")]
    [TestCase("2 cups", 0, 2, "1 cups")]
    [TestCase("½ cup\n¼ cup\n¾ cup\n⅓ cup\n⅔ cup\n⅛ cup\n⅜ cup\n⅝ cup\n⅞ cup", 2, 4, "1 cup|0.5 cup|1.5 cup|0.67 cup|1.33 cup|0.25 cup|0.75 cup|1.25 cup|1.75 cup")]
    [TestCase("1 2 cups\n2cups\n1-2 cups\n1/0 cup\n1.5 cups\n2 1/2 cups\n1½ cups\n1 ½ cups", 2, 4, "1 2 cups|2cups|1-2 cups|1/0 cup|3 cups|5 cups|3 cups|3 cups")]
    [TestCase("1 cup", 8, 1, "0.13 cup")]
    [TestCase("2 cups\n\nsalt", 4, 8, "4 cups||salt")]
    [TestCase("", 4, 6, "")]
    [TestCase("1/3 cup", 3, 1, "0.11 cup")]
    [TestCase("٢ cups rice", 4, 8, "٢ cups rice")]
    [TestCase("２ cups rice", 4, 8, "２ cups rice")]
    public void ScalesLeadingQuantities(string ingredients, int serves, int portions, string expected)
    {
        // Arrange
        string[] lines = expected.Split('|');

        // Act
        IReadOnlyList<string> actual = IngredientScale.Lines(ingredients, serves, portions);

        // Assert
        Assert.That(actual, Is.EqualTo(lines), "Ingredient quantities should scale from the recipe's original servings.");
    }

    [Test]
    public void LeavesANonFiniteQuantityUnscaled()
    {
        // Arrange
        string line = new string('9', 309) + " cups";

        // Act
        IReadOnlyList<string> actual = IngredientScale.Lines(line, 1, 2);

        // Assert
        Assert.That(actual, Is.EqualTo(new[] { line }), "A quantity that cannot be represented should stay as written.");
    }
}
