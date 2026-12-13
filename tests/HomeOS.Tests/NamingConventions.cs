using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace HomeOS.Tests;

internal static class NamingConventions
{
    private static readonly HashSet<string> ShortNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "Id", "Ip", "Ui", "To", "At", "In", "Of", "_",
    };

    internal static IEnumerable<string> Check(string path, string source)
    {
        SyntaxNode root = CSharpSyntaxTree.ParseText(source, path: path).GetRoot();
        return root.DescendantNodes().Select(NameOf)
            .Where(name => name.ValueText.Length is > 0 and < 3 && !ShortNames.Contains(name.ValueText))
            .Select(name => $"{path}:{name.GetLocation().GetLineSpan().StartLinePosition.Line + 1} rename '{name.ValueText}'");
    }

    private static SyntaxToken NameOf(SyntaxNode node) => node switch
    {
        VariableDeclaratorSyntax variable => variable.Identifier,
        ParameterSyntax parameter => parameter.Identifier,
        MethodDeclarationSyntax method => method.Identifier,
        LocalFunctionStatementSyntax function => function.Identifier,
        PropertyDeclarationSyntax property => property.Identifier,
        ForEachStatementSyntax loop => loop.Identifier,
        SingleVariableDesignationSyntax designation => designation.Identifier,
        CatchDeclarationSyntax handler => handler.Identifier,
        EnumMemberDeclarationSyntax entry => entry.Identifier,
        _ => default,
    };
}
