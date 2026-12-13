namespace HomeOS.Tests;

[TestFixture]
public sealed class TypeFileConventionTests
{
    [TestCase("src/Calendar.cs", "class Calendar {}", true, 0)]
    [TestCase("src/Calendar.cs", "class Agenda {}", true, 1)]
    [TestCase("src/Calendar.cs", "class Calendar {} interface IClock {}", true, 2)]
    [TestCase("src/Calendar.cs", "class Calendar { class View {} }", true, 1)]
    [TestCase("tests/Calendar.cs", "class Calendar { class Fixture {} }", false, 0)]
    [TestCase("src/Contracts/Clock.cs", "record ClockRequest(); record ClockResponse();", true, 0)]
    [TestCase("src/Contracts/Clock.cs", "record ClockRequest(); class ClockResponse {}", true, 2)]
    public void FindsMismatchedFilesAndNestedProductionTypes(string path, string source, bool production, int expected)
    {
        // Arrange
        const string prefix = "namespace HomeOS.Sample; ";

        // Act
        string[] issues = TypeFileConventions.Check(path, prefix + source, production).ToArray();

        // Assert
        Assert.That(issues, Has.Length.EqualTo(expected), "The file rule should allow a named type and related contract records.");
    }

    [Test]
    public void CSharpTypesUseDedicatedFiles()
    {
        // Arrange
        string root = ConventionSources.FindRoot();

        // Act
        string[] issues = [.. CheckFolder(root, "src", true), .. CheckFolder(root, "tests", false)];

        // Assert
        Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
    }

    private static IEnumerable<string> CheckFolder(string root, string folder, bool production) =>
        ConventionSources.FindCSharp(root, folder).SelectMany(path =>
            TypeFileConventions.Check(Path.GetRelativePath(root, path), File.ReadAllText(path), production));
}
