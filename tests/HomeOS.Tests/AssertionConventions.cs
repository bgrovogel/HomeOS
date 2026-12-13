using Microsoft.CodeAnalysis;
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

    internal static IEnumerable<string> FindMissingMessages(string path, string source)
    {
        return CSharpSyntaxTree.ParseText(source, path: path).GetRoot().DescendantNodes()
            .OfType<InvocationExpressionSyntax>()
            .Where(call => call.Expression is MemberAccessExpressionSyntax access
                && Receiver(access) == "Assert" && access.Name.Identifier.ValueText is "That" or "ThatAsync")
            .Where(call => !HasMessage(call.ArgumentList.Arguments))
            .Select(call => $"{path}:{call.GetLocation().GetLineSpan().StartLinePosition.Line + 1} give this NUnit assertion a failure message");
    }

    private static bool HasMessage(SeparatedSyntaxList<ArgumentSyntax> arguments)
    {
        ArgumentSyntax? message = arguments.FirstOrDefault(argument => argument.NameColon?.Name.Identifier.ValueText == "message");
        if (message is null && arguments.Count >= 3 && arguments[2].NameColon is null) message = arguments[2];
        if (message is null && arguments.Count == 2 && arguments[1].Expression.IsKind(SyntaxKind.StringLiteralExpression))
            message = arguments[1];
        if (message is null) return false;
        return message.Expression is not LiteralExpressionSyntax literal
            || literal.IsKind(SyntaxKind.StringLiteralExpression) && !string.IsNullOrWhiteSpace(literal.Token.ValueText);
    }

    private static string Receiver(MemberAccessExpressionSyntax access) =>
        access.Expression is MemberAccessExpressionSyntax qualified
            ? qualified.Name.Identifier.ValueText
            : access.Expression.ToString();

    internal static IEnumerable<string> FindUngroupedAssertions(string path, string source)
    {
        return CSharpSyntaxTree.ParseText(source, path: path).GetRoot().DescendantNodes().OfType<BlockSyntax>()
            .Where(block => !block.Ancestors().Any(IsMultipleScope))
            .SelectMany(block => FindRuns(path, block.Statements));
    }

    private static IEnumerable<string> FindRuns(string path, SyntaxList<StatementSyntax> statements)
    {
        List<StatementSyntax> run = [];
        foreach (StatementSyntax statement in statements)
        {
            if (statement is LocalDeclarationStatementSyntax declaration && declaration.UsingKeyword.IsKind(SyntaxKind.UsingKeyword)
                && declaration.Declaration.Variables.Any(variable => IsScopeInvocation(variable.Initializer?.Value)))
                break;

            if (statement is ExpressionStatementSyntax expression && expression.Expression is InvocationExpressionSyntax invocation
                && IsAssertMethod(invocation, "That", "ThatAsync") && !Prerequisite(statement))
            {
                run.Add(statement);
                continue;
            }

            if (run.Count > 1) yield return ReportRun(path, run);
            run.Clear();
        }

        if (run.Count > 1) yield return ReportRun(path, run);
    }

    private static bool Prerequisite(StatementSyntax statement) => statement.GetLeadingTrivia()
        .Any(trivia => trivia.IsKind(SyntaxKind.SingleLineCommentTrivia)
            && trivia.ToString().StartsWith("// Prerequisite ", StringComparison.Ordinal));

    private static bool IsMultipleScope(SyntaxNode node) => node switch
    {
        UsingStatementSyntax scope => IsScopeInvocation(scope.Expression),
        InvocationExpressionSyntax invocation => IsAssertMethod(invocation, "Multiple", "MultipleAsync"),
        _ => false,
    };

    private static bool IsScopeInvocation(ExpressionSyntax? expression) =>
        expression is InvocationExpressionSyntax invocation && IsAssertMethod(invocation, "EnterMultipleScope");

    private static bool IsAssertMethod(InvocationExpressionSyntax invocation, params string[] methods) =>
        invocation.Expression is MemberAccessExpressionSyntax access && Receiver(access) == "Assert"
        && methods.Contains(access.Name.Identifier.ValueText, StringComparer.Ordinal);

    private static string ReportRun(string path, List<StatementSyntax> run)
    {
        int start = run[0].GetLocation().GetLineSpan().StartLinePosition.Line + 1;
        int end = run[^1].GetLocation().GetLineSpan().EndLinePosition.Line + 1;
        return $"{path}:{start}-{end} group these independent NUnit assertions";
    }

    private static bool IsLegacyCall(InvocationExpressionSyntax invocation)
    {
        if (invocation.Expression is not MemberAccessExpressionSyntax access)
        {
            return false;
        }

        string receiver = Receiver(access);
        string method = access.Name.Identifier.ValueText;
        return receiver == "ClassicAssert" || receiver == "Assert" && method is not
            ("That" or "ThatAsync" or "Multiple" or "MultipleAsync" or "EnterMultipleScope" or "Fail" or "Ignore" or "Inconclusive" or "Warn" or "Pass");
    }
}
