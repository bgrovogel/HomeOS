namespace HomeOS.Tests;

[TestFixture]
public sealed class NamingConventionTests
{
    [TestCase("void Run() { int x = 0; }", 1)]
    [TestCase("void Run() => items.Select(p => p.Name);", 1)]
    [TestCase("void Go(string n) {}", 2)]
    [TestCase("void Run(string id, string ip) => items.Select(_ => 1);", 0)]
    [TestCase("void Run() { var (month, day) = value; }", 0)]
    public void FindsShortIdentifiersButAllowsEstablishedTerms(string member, int expected)
    {
        // Arrange
        string source = $"class Example {{ {member} }}";

        // Act
        string[] issues = NamingConventions.Check("Example.cs", source).ToArray();

        // Assert
        Assert.That(issues, Has.Length.EqualTo(expected), "The scanner should flag short names that do not describe the declared value.");
    }

    [Test]
    public void CSharpIdentifiersUseDescriptiveNames()
    {
        // Arrange
        string root = ConventionSources.FindRoot();
        string[] paths = [.. ConventionSources.FindCSharp(root, "src"), .. ConventionSources.FindCSharp(root, "tests")];

        // Act
        string[] issues = paths.SelectMany(path => NamingConventions.Check(Path.GetRelativePath(root, path), File.ReadAllText(path))).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(paths, Is.Not.Empty, "The naming gate must scan production and test source files.");
            Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
        }
    }
}
