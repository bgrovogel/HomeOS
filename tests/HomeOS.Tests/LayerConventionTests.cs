using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using System.Xml.Linq;

namespace HomeOS.Tests;

[TestFixture]
public sealed class LayerConventionTests
{
    [TestCase("<Project><ItemGroup><PackageReference Include='Database' /></ItemGroup></Project>", "Database")]
    [TestCase("<Project><ItemGroup><ProjectReference Include='Api.csproj' /></ItemGroup></Project>", "Api.csproj")]
    public void DetectsAForbiddenCoreReference(string project, string reference)
    {
        // Arrange
        XDocument configuration = XDocument.Parse(project);

        // Act
        string[] references = References(configuration).ToArray();

        // Assert
        Assert.That(references, Is.EqualTo(new[] { reference }), "The rule must see both package and project references.");
    }

    [TestCase("using Microsoft.EntityFrameworkCore;", true)]
    [TestCase("using data = Microsoft.Data.Sqlite;", true)]
    [TestCase("using static System.Math;", false)]
    [TestCase("global using HomeOS.Core.Calendar;", false)]
    public void ChecksCoreUsingDirectives(string source, bool invalid)
    {
        // Arrange
        const string path = "sample.cs";

        // Act
        string[] issues = DisallowedCoreUsings(path, source).ToArray();

        // Assert
        Assert.That(issues, Has.Length.EqualTo(invalid ? 1 : 0), "Core imports must stay inside runtime and Core namespaces.");
    }

    [Test]
    public void ProjectReferencesAndCoreSourcePointInward()
    {
        // Arrange
        string root = ConventionSources.FindRoot();
        string core = Path.Combine(root, "src", "HomeOS.Core", "HomeOS.Core.csproj");
        string api = Path.Combine(root, "src", "HomeOS.Api", "HomeOS.Api.csproj");
        string[] coreSource = ConventionSources.FindCSharp(root, "src/HomeOS.Core");

        // Act
        string[] coreRefs = References(XDocument.Load(core)).ToArray();
        string[] apiProjects = XDocument.Load(api).Descendants("ProjectReference")
            .Select(reference => (string?)reference.Attribute("Include") ?? string.Empty)
            .Select(reference => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(api)!, reference.Replace('\\', Path.DirectorySeparatorChar))))
            .ToArray();
        string[] coreUsings = coreSource.SelectMany(path => DisallowedCoreUsings(Path.GetRelativePath(root, path), File.ReadAllText(path))).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(coreRefs, Is.Empty, "Core cannot declare project or package dependencies.");
            Assert.That(apiProjects, Is.EqualTo(new[] { core }), "The API may depend on Core through its only project reference.");
            Assert.That(coreSource, Is.Not.Empty, "The dependency check must scan actual Core source.");
            Assert.That(coreUsings, Is.Empty, string.Join(Environment.NewLine, coreUsings));
        }
    }

    private static IEnumerable<string> References(XDocument project) => project.Descendants()
        .Where(element => element.Name.LocalName is "PackageReference" or "ProjectReference" or "FrameworkReference" or "Reference")
        .Select(element => (string?)element.Attribute("Include") ?? element.Name.LocalName);

    private static IEnumerable<string> DisallowedCoreUsings(string path, string source)
    {
        return CSharpSyntaxTree.ParseText(source, path: path).GetRoot().DescendantNodes().OfType<UsingDirectiveSyntax>()
            .Where(directive => !IsCoreNamespace(directive.Name?.ToString() ?? string.Empty))
            .Select(directive => $"{path}:{directive.GetLocation().GetLineSpan().StartLinePosition.Line + 1} unexpected Core import {directive.Name}");
    }

    private static bool IsCoreNamespace(string name)
    {
        name = name.Replace("global::", "", StringComparison.Ordinal);
        return name is "System" or "HomeOS.Core" || name.StartsWith("System.", StringComparison.Ordinal)
            || name.StartsWith("HomeOS.Core.", StringComparison.Ordinal);
    }
}
