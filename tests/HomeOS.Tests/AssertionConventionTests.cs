namespace HomeOS.Tests;

[TestFixture]
public sealed class AssertionConventionTests
{
    [TestCase("Assert.AreEqual(3, actual);", true)]
    [TestCase("ClassicAssert.IsTrue(found);", true)]
    [TestCase("Assert.That(actual, Is.EqualTo(3), \"The selected owner is missing.\");", false)]
    [TestCase("Assert.EnterMultipleScope();", false)]
    public void RecognizesLegacyAssertionCalls(string snippet, bool invalid)
    {
        // Arrange
        string source = $"class Example {{ void Check() {{ {snippet} }} }}";

        // Act
        string[] issues = AssertionConventions.FindLegacyCalls("Example.cs", source);

        // Assert
        Assert.That(issues, Has.Length.EqualTo(invalid ? 1 : 0),
            "Constraint assertions and multiple-assert scopes should pass, while classic assertions should produce a diagnostic.");
    }

    [Test]
    public void EveryNUnitSourceUsesTheConstraintModel()
    {
        // Arrange
        DirectoryInfo? root = new(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "HomeOS.slnx")))
        {
            root = root.Parent;
        }

        Assert.That(root, Is.Not.Null, "The convention gate must locate the HomeOS source checkout.");
        string[] paths = Directory.GetFiles(Path.Combine(root!.FullName, "tests", "HomeOS.Tests"), "*.cs")
            .Order(StringComparer.Ordinal)
            .ToArray();

        // Act
        string[] issues = paths
            .SelectMany(path => AssertionConventions.FindLegacyCalls(Path.GetRelativePath(root.FullName, path), File.ReadAllText(path)))
            .ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(paths, Is.Not.Empty, "The gate must inspect actual NUnit test files.");
            Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
        }
    }
}
