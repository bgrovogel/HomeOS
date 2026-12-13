using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace HomeOS.Tests;

internal static class AssertionConventions
{
    internal static string[] FindLegacyCalls(string path, string source)
    {
        return CSharpSyntaxTree.ParseText(source, path: path).GetRoot().DescendantNodes()
            .OfType<InvocationExpressionSyntax>()
            .Where(IsLegacyCall)
            .Select(invocation => $"{path}:{invocation.GetLocation().GetLineSpan().StartLinePosition.Line + 1} use Assert.That with a constraint")
            .ToArray();
    }

    private static bool IsLegacyCall(InvocationExpressionSyntax invocation)
    {
        if (invocation.Expression is not MemberAccessExpressionSyntax access)
        {
            return false;
        }

        string receiver = access.Expression is MemberAccessExpressionSyntax qualified
            ? qualified.Name.Identifier.ValueText
            : access.Expression.ToString();
        string method = access.Name.Identifier.ValueText;
        return receiver == "ClassicAssert" || receiver == "Assert" && method is not
            ("That" or "ThatAsync" or "Multiple" or "MultipleAsync" or "EnterMultipleScope" or "Fail" or "Ignore" or "Inconclusive" or "Warn" or "Pass");
    }
}
