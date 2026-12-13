namespace HomeOS.Tests;

[TestFixture]
public sealed class ComplexityConventionTests
{
    private const int DefaultLines = 50;
    private const int DefaultPaths = 12;
    private static readonly Dictionary<string, (int Lines, int Paths)> Baselines = new(StringComparer.Ordinal)
    {
        ["src/HomeOS.Api/CalendarAppointments.cs:AppointmentDraft.Build(string,IReadOnlySet<DateOnly>?)"] = (DefaultLines, 20),
        ["src/HomeOS.Api/CalendarAppointments.cs:CalendarAppointments.Change(string,DateOnly?,AppointmentDraft?,HttpContext)"] = (DefaultLines, 16),
        ["src/HomeOS.Api/CalendarImport.cs:CalendarImport.Parse(string,string,DateOnly,TimeZoneInfo)"] = (DefaultLines, 21),
        ["src/HomeOS.Api/HouseholdSections.cs:HouseholdSections.Valid(string,JsonElement)"] = (DefaultLines, 17),
        ["src/HomeOS.Api/HouseholdSections.cs:HouseholdSections.Import(string)"] = (DefaultLines, 14),
        ["src/HomeOS.Api/Subscriptions.cs:LinkRequest.Address()"] = (DefaultLines, 25),
    };

    [Test]
    public void CountsBranchesAndLinesForMethodsAndConstructors()
    {
        // Arrange
        const string source = """
            class Example
            {
                Example(bool left, bool right)
                {
                    if (left || right) Run();
                }
                void Run() { }
            }
            """;

        // Act
        (string Name, int Line, int Lines, int Paths)[] measurements = ComplexityConventions.Measure(source).ToArray();

        // Assert
        Assert.That(measurements, Is.EqualTo(new[]
        {
            ("Example..ctor(bool,bool)", 3, 4, 3),
            ("Example.Run()", 7, 1, 1),
        }), "Complexity counts each branch and short circuit in addition to the initial path.");
    }

    [Test]
    public void ProductionMethodsStayWithinTheirComplexityLimits()
    {
        // Arrange
        string root = ConventionSources.FindRoot();
        string[] paths = ConventionSources.FindCSharp(root, "src");
        List<string> issues = [];
        HashSet<string> seen = new(StringComparer.Ordinal);

        // Act
        foreach (string path in paths)
        {
            string relative = Path.GetRelativePath(root, path).Replace('\\', '/');
            foreach ((string? name, int line, int lines, int pathsCount) in ComplexityConventions.Measure(File.ReadAllText(path)))
            {
                string identity = $"{relative}:{name}";
                (int lineLimit, int pathLimit) = Baselines.GetValueOrDefault(identity, (DefaultLines, DefaultPaths));
                if (lines > lineLimit || pathsCount > pathLimit)
                {
                    issues.Add($"{relative}:{line} {identity} | {lines} lines | {pathsCount} paths");
                }

                if (Baselines.ContainsKey(identity))
                {
                    seen.Add(identity);
                    if (Math.Max(lines, DefaultLines) < lineLimit || Math.Max(pathsCount, DefaultPaths) < pathLimit)
                        issues.Add($"{relative}:{line} lower the saved complexity limit for {name}");
                }
            }
        }

        foreach (string unused in Baselines.Keys.Except(seen, StringComparer.Ordinal))
            issues.Add($"{unused} remove the stale complexity baseline");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(paths, Is.Not.Empty, "The convention gate must discover production C# source files.");
            Assert.That(issues, Is.Empty, string.Join(Environment.NewLine, issues));
        }
    }
}
