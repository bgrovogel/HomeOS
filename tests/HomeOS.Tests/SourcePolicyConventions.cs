using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using System.Text.RegularExpressions;

namespace HomeOS.Tests;

internal static partial class SourcePolicyConventions
{
    private static readonly HashSet<string> LogFields = new(StringComparer.Ordinal)
    {
        "Attempt", "CorrelationId", "Count", "DeviceId", "DurationMs", "ElapsedMs", "HouseholdId",
        "Method", "Operation", "RequestId", "RetryCount", "RouteName", "StatusCode",
    };

    [GeneratedRegex(@"(?<!\{)\{(?<field>\w+)(?:[, :][^{}]*)?\}(?!\})", RegexOptions.CultureInvariant)]
    private static partial Regex Fields();

    internal static IEnumerable<string> Check(string path, string source)
    {
        SyntaxNode root = CSharpSyntaxTree.ParseText(source, path: path).GetRoot();
        foreach (PragmaWarningDirectiveTriviaSyntax pragma in root.DescendantTrivia(descendIntoTrivia: true)
            .Select(trivia => trivia.GetStructure()).OfType<PragmaWarningDirectiveTriviaSyntax>())
        {
            if (pragma.DisableOrRestoreKeyword.IsKind(SyntaxKind.DisableKeyword)
                && !pragma.DescendantTrivia().Any(trivia => trivia.IsKind(SyntaxKind.SingleLineCommentTrivia)
                    && !string.IsNullOrWhiteSpace(trivia.ToString()[2..])))
                yield return Issue(pragma, "explain why this warning is being disabled");
        }

        foreach (AttributeSyntax attribute in root.DescendantNodes().OfType<AttributeSyntax>())
        {
            string name = AttributeName(attribute.Name).Replace("Attribute", "", StringComparison.Ordinal);
            if (name is "SuppressMessage" or "UnconditionalSuppressMessage" or "ExcludeFromCodeCoverage")
            {
                AttributeArgumentSyntax? justification = attribute.ArgumentList?.Arguments.FirstOrDefault(argument =>
                    argument.NameEquals?.Name.Identifier.ValueText == "Justification");
                if (Literal(justification?.Expression) is not { } reason || string.IsNullOrWhiteSpace(reason))
                    yield return Issue(attribute, "give this suppression a justification");
            }

            if (name == "LoggerMessage")
            {
                AttributeArgumentSyntax? message = attribute.ArgumentList?.Arguments.FirstOrDefault(argument =>
                    argument.NameEquals?.Name.Identifier.ValueText == "Message"
                    || argument.NameColon?.Name.Identifier.ValueText == "message"
                    || (argument.NameEquals is null && Literal(argument.Expression) is not null));
                if (message is null) continue;
                foreach (string issue in CheckTemplate(message, Literal(message.Expression))) yield return issue;
            }
        }

        foreach (InvocationExpressionSyntax call in root.DescendantNodes().OfType<InvocationExpressionSyntax>())
        {
            if (call.Expression is not MemberAccessExpressionSyntax access || access.Name.Identifier.ValueText is not
                ("Log" or "LogTrace" or "LogDebug" or "LogInformation" or "LogWarning" or "LogError" or "LogCritical"))
                continue;

            ArgumentSyntax? message = call.ArgumentList.Arguments.FirstOrDefault(argument =>
                argument.NameColon?.Name.Identifier.ValueText == "message" || Literal(argument.Expression) is not null
                || argument.Expression is InterpolatedStringExpressionSyntax
                || argument.Expression.IsKind(SyntaxKind.AddExpression));
            foreach (string issue in CheckTemplate(call, Literal(message?.Expression))) yield return issue;
        }
    }

    private static IEnumerable<string> CheckTemplate(SyntaxNode node, string? template)
    {
        if (template is null)
        {
            yield return Issue(node, "use a literal structured log template");
            yield break;
        }

        foreach (Match match in Fields().Matches(template))
        {
            string name = match.Groups["field"].Value;
            if (!LogFields.Contains(name)) yield return Issue(node, $"log field {name} is outside the permitted set");
        }
    }

    private static string? Literal(ExpressionSyntax? expression) =>
        expression is LiteralExpressionSyntax literal && literal.IsKind(SyntaxKind.StringLiteralExpression)
            ? literal.Token.ValueText : null;

    private static string AttributeName(NameSyntax name) => name switch
    {
        QualifiedNameSyntax qualified => qualified.Right.Identifier.ValueText,
        SimpleNameSyntax simple => simple.Identifier.ValueText,
        AliasQualifiedNameSyntax alias => alias.Name.Identifier.ValueText,
        _ => name.ToString(),
    };

    private static string Issue(SyntaxNode node, string reason)
    {
        FileLinePositionSpan span = node.GetLocation().GetLineSpan();
        return $"{span.Path}:{span.StartLinePosition.Line + 1} {reason}";
    }
}
