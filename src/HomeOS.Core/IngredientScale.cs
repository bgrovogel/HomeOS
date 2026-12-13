using System.Globalization;
using System.Text.RegularExpressions;

namespace HomeOS.Core;

/// <summary>Scales leading ingredient quantities from a recipe's original serving count.</summary>
public static partial class IngredientScale
{
    private static readonly Dictionary<string, string> Fractions = new(StringComparer.Ordinal)
    {
        ["½"] = "1/2",
        ["¼"] = "1/4",
        ["¾"] = "3/4",
        ["⅓"] = "1/3",
        ["⅔"] = "2/3",
        ["⅛"] = "1/8",
        ["⅜"] = "3/8",
        ["⅝"] = "5/8",
        ["⅞"] = "7/8",
    };

    /// <summary>Returns each ingredient line adjusted for the requested portions.</summary>
    /// <param name="ingredients">Ingredient lines separated by newline.</param>
    /// <param name="serves">The recipe's original serving count. Zero uses four.</param>
    /// <param name="portions">The desired servings. Zero keeps the original quantities.</param>
    public static IReadOnlyList<string> Lines(string ingredients, int serves, int portions)
    {
        int baseline = serves > 0 ? serves : 4;
        double ratio = portions > 0 ? (double)portions / baseline : 1;
        return ingredients.Split('\n').Select(line => ScaleLine(line, ratio)).ToArray();
    }

    private static string ScaleLine(string line, double ratio)
    {
        if (!double.IsFinite(ratio) || ratio == 1) return line;
        string prepared = ConvertLeadingFraction(line.Trim());
        return LeadingQuantity().Replace(prepared, match => Scaled(match, ratio), 1);
    }

    private static string ConvertLeadingFraction(string line)
    {
        Match match = LeadingFraction().Match(line);
        if (!match.Success || !Fractions.TryGetValue(match.Groups[2].Value, out string? ascii)) return line;
        string digits = match.Groups[1].Value;
        string prefix = digits.Length == 0 ? ascii : digits + " " + ascii;
        return string.Concat(prefix, line.AsSpan(match.Length));
    }

    private static string Scaled(Match match, double ratio)
    {
        string amount = match.Groups[2].Value;
        bool wholePresent = match.Groups[1].Success;
        if (wholePresent && !amount.Contains('/')) return match.Value;
        if (!TryQuantity(amount, out double numerator, out double denominator) || denominator == 0) return match.Value;
        double whole = 0;
        if (wholePresent && !double.TryParse(match.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out whole))
            return match.Value;
        double rounded = Math.Round((whole + numerator / denominator) * ratio * 100, MidpointRounding.AwayFromZero) / 100;
        if (!double.IsFinite(rounded)) return match.Value;
        return rounded.ToString("0.##", CultureInfo.InvariantCulture);
    }

    private static bool TryQuantity(string amount, out double numerator, out double denominator)
    {
        denominator = 1;
        int slash = amount.IndexOf('/');
        if (slash < 0)
            return double.TryParse(amount, NumberStyles.Float, CultureInfo.InvariantCulture, out numerator);
        return double.TryParse(amount[..slash], NumberStyles.Float, CultureInfo.InvariantCulture, out numerator)
            && double.TryParse(amount[(slash + 1)..], NumberStyles.Float, CultureInfo.InvariantCulture, out denominator);
    }

    [GeneratedRegex(@"^([0-9]*)\s*([½¼¾⅓⅔⅛⅜⅝⅞])(?=\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex LeadingFraction();

    [GeneratedRegex(@"^(?:([0-9]+)\s+)?([0-9]+/[0-9]+|[0-9]+(?:\.[0-9]+)?)(?=\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex LeadingQuantity();
}
