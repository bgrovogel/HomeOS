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

    [TestCase("Assert.That(actual, Is.True);", true)]
    [TestCase("Assert.That(actual, Is.True, \"\");", true)]
    [TestCase("Assert.That(actual, Is.True, \"The camera tile should be visible.\");", false)]
    [TestCase("Assert.That(actual, message: reason);", false)]
    public void RecognizesAssertionsMissingFailureMessages(string snippet, bool invalid)
    {
        // Arrange
        string source = $"class Example {{ void Check() {{ {snippet} }} }}";

        // Act
        string[] issues = AssertionConventions.FindMissingMessages("Example.cs", source).ToArray();

        // Assert
        Assert.That(issues, Has.Length.EqualTo(invalid ? 1 : 0),
            "The scanner should reject absent and blank assertion messages.");
    }

    [TestCase("Assert.That(first, Is.True); Assert.That(second, Is.True);", 1)]
    [TestCase("using (Assert.EnterMultipleScope()) { Assert.That(first, Is.True); Assert.That(second, Is.True); }", 0)]
    [TestCase("using IDisposable scope = Assert.EnterMultipleScope(); Assert.That(first, Is.True); Assert.That(second, Is.True);", 0)]
    [TestCase("Assert.Multiple(() => { Assert.That(first, Is.True); Assert.That(second, Is.True); });", 0)]
    [TestCase("// Prerequisite before reading the result\nAssert.That(hasResult, Is.True); Assert.That(result, Is.True);", 0)]
    public void RecognizesIndependentAssertionsOutsideMultipleScopes(string snippet, int expected)
    {
        // Arrange
        string source = $"class Example {{ void Check() {{\n{snippet}\n}} }}";

        // Act
        string[] issues = AssertionConventions.FindUngroupedAssertions("Example.cs", source).ToArray();

        // Assert
        Assert.That(issues, Has.Length.EqualTo(expected), "Independent assertions should share a scope while prerequisites may fail immediately.");
    }

    [Test]
    public void EveryNUnitSourceUsesConstraintAssertionsWithMessages()
    {
        // Arrange
        string root = ConventionSources.FindRoot();
        string[] paths = ConventionSources.FindCSharp(root, "tests");

        // Act
        string[] issues = paths
             .SelectMany(path => CheckSource(root, path))
            .ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(paths, Is.Not.Empty, "The gate must inspect actual NUnit test files.");
            Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
        }
    }
    private static IEnumerable<string> CheckSource(string root, string path)
    {
        string relative = Path.GetRelativePath(root, path);
        string source = File.ReadAllText(path);
        return AssertionConventions.FindLegacyCalls(relative, source)
            .Concat(AssertionConventions.FindMissingMessages(relative, source))
            .Concat(AssertionConventions.FindUngroupedAssertions(relative, source));
    }
}
