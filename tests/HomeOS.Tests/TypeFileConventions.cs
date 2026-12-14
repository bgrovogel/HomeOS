using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace HomeOS.Tests;

internal static class TypeFileConventions
{
    internal static IEnumerable<string> Check(string path, string source, bool production)
    {
        SyntaxNode root = CSharpSyntaxTree.ParseText(source, path: path).GetRoot();
        (SyntaxNode Node, string Name)[] declarations = root.DescendantNodes().Select(node => node switch
        {
            BaseTypeDeclarationSyntax type => (Node: node, Name: type.Identifier.ValueText),
            DelegateDeclarationSyntax type => (Node: node, Name: type.Identifier.ValueText),
            _ => (Node: node, Name: string.Empty),
        }).Where(entry => entry.Name.Length > 0).ToArray();
        (SyntaxNode Node, string Name)[] topLevel = declarations
            .Where(entry => entry.Node.Parent is CompilationUnitSyntax or BaseNamespaceDeclarationSyntax)
            .ToArray();

        if (topLevel.Length > 0 && !IsContractFile(path, topLevel))
        {
            string fileName = Path.GetFileNameWithoutExtension(path.Replace('\\', '/'));
            foreach ((SyntaxNode node, string name) in topLevel)
            {
                if (name != fileName || topLevel.Length > 1)
                    yield return Issue(node, $"place {name} in its own {name}.cs file");
            }
        }

        if (!production) yield break;
        foreach ((SyntaxNode node, string name) in declarations.Where(entry =>
            entry.Node.Ancestors().Any(parent => parent is TypeDeclarationSyntax)))
        {
            yield return Issue(node, $"move nested production type {name} to a top-level file");
        }
    }

    private static bool IsContractFile(string path, (SyntaxNode Node, string Name)[] declarations) =>
        path.Replace('\\', '/').Contains("/Contracts/", StringComparison.Ordinal)
        && declarations.All(entry => entry.Node is RecordDeclarationSyntax
            && (entry.Name.EndsWith("Request", StringComparison.Ordinal) || entry.Name.EndsWith("Response", StringComparison.Ordinal)));

    private static string Issue(SyntaxNode node, string reason)
    {
        FileLinePositionSpan span = node.GetLocation().GetLineSpan();
        return $"{span.Path}:{span.StartLinePosition.Line + 1} {reason}";
    }
}
