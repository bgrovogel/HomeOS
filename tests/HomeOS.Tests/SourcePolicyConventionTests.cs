namespace HomeOS.Tests;

[TestFixture]
public sealed class SourcePolicyConventionTests
{
    [TestCase("[SuppressMessage(\"Naming\", \"X\")] class Example {}", "give this suppression")]
    [TestCase("#pragma warning disable CS1591\nclass Example {}", "explain why")]
    [TestCase("class Example { void Run() { logger.LogInformation($\"Owner {owner}\"); } }", "literal structured")]
    [TestCase("class Example { void Run() { logger.LogInformation(\"Loaded {OwnerName}\", owner); } }", "OwnerName")]
    [TestCase("[LoggerMessage(Message = \"Failed {Token}\")] partial void Run();", "Token")]
    public void FlagsMissingJustificationsAndDisallowedLogMessages(string source, string reason)
    {
        // Arrange
        const string path = "Example.cs";

        // Act
        string[] issues = SourcePolicyConventions.Check(path, source).ToArray();

        // Assert
        Assert.That(issues, Has.Some.Matches<string>(issue => issue is not null && issue.StartsWith(path + ":1", StringComparison.Ordinal)
            && issue.Contains(reason, StringComparison.Ordinal)), "The scanner must report the unsafe source and line.");
    }

    [Test]
    public void AcceptsReasonedSuppressionsAndApprovedStructuredFields()
    {
        // Arrange
        const string source = """
            #pragma warning disable CS1591 // Synthetic fixture tests a generated type
            [ExcludeFromCodeCoverage(Justification = "Generated entry point")]
            class Example
            {
                void Run() => logger.LogInformation("Completed {Operation} in {ElapsedMs} ms", operation, elapsed);
            }
            """;

        // Act
        string[] issues = SourcePolicyConventions.Check("Example.cs", source).ToArray();

        // Assert
        Assert.That(issues, Is.Empty, "Justified suppressions and approved structured fields must pass.");
    }

    [Test]
    public void RepositoryCSharpFollowsLogAndSuppressionRules()
    {
        // Arrange
        string root = ConventionSources.FindRoot();
        string[] paths = [.. ConventionSources.FindCSharp(root, "src"), .. ConventionSources.FindCSharp(root, "tests")];

        // Act
        string[] issues = paths.SelectMany(path => SourcePolicyConventions.Check(Path.GetRelativePath(root, path), File.ReadAllText(path))).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(paths, Is.Not.Empty, "The gate must inspect production and test source.");
            Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
        }
    }
}
