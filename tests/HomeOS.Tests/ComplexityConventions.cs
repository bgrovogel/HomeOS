using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace HomeOS.Tests;

internal static class ComplexityConventions
{
    internal static IEnumerable<(string Name, int Line, int Lines, int Paths)> Measure(string source)
    {
        return CSharpSyntaxTree.ParseText(source).GetRoot().DescendantNodes()
            .OfType<BaseMethodDeclarationSyntax>()
            .Where(member => member is MethodDeclarationSyntax or ConstructorDeclarationSyntax)
            .Select(MeasureMember);
    }

    private static (string Name, int Line, int Lines, int Paths) MeasureMember(BaseMethodDeclarationSyntax member)
    {
        string owner = string.Join('.', member.Ancestors().OfType<TypeDeclarationSyntax>().Reverse()
            .Select(type => type.Identifier.ValueText));
        string name = member is MethodDeclarationSyntax method ? method.Identifier.ValueText : ".ctor";
        string arguments = string.Join(',', member.ParameterList.Parameters.Select(parameter => parameter.Type?.ToString()));
        FileLinePositionSpan span = member.GetLocation().GetLineSpan();
        int lines = span.EndLinePosition.Line - span.StartLinePosition.Line + 1;
        int paths = 1 + member.DescendantNodes(node => node is not LocalFunctionStatementSyntax)
            .Count(node => node.Kind() is SyntaxKind.IfStatement or SyntaxKind.ForStatement or SyntaxKind.ForEachStatement
                or SyntaxKind.ForEachVariableStatement or SyntaxKind.WhileStatement or SyntaxKind.DoStatement
                or SyntaxKind.CaseSwitchLabel or SyntaxKind.CasePatternSwitchLabel or SyntaxKind.SwitchExpressionArm
                or SyntaxKind.CatchClause or SyntaxKind.ConditionalExpression or SyntaxKind.LogicalAndExpression
                or SyntaxKind.LogicalOrExpression or SyntaxKind.CoalesceExpression or SyntaxKind.OrPattern);
        return ($"{owner}.{name}({arguments})", span.StartLinePosition.Line + 1, lines, paths);
    }
}
