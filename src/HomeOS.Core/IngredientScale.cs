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
        if (ratio == 1) return line;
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
        int slash = amount.IndexOf('/');
        double numerator = double.Parse(slash < 0 ? amount : amount[..slash], CultureInfo.InvariantCulture);
        double denominator = slash < 0 ? 1 : double.Parse(amount[(slash + 1)..], CultureInfo.InvariantCulture);
        if (denominator == 0) return match.Value;
        double whole = wholePresent ? double.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) : 0;
        double rounded = Math.Round((whole + numerator / denominator) * ratio * 100, MidpointRounding.AwayFromZero) / 100;
        return rounded.ToString("0.##", CultureInfo.InvariantCulture);
    }

    [GeneratedRegex(@"^(\d*)\s*([½¼¾⅓⅔⅛⅜⅝⅞])(?=\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex LeadingFraction();

    [GeneratedRegex(@"^(?:(\d+)\s+)?(\d+/\d+|\d+(?:\.\d+)?)(?=\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex LeadingQuantity();
}
