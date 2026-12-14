namespace HomeOS.Core;

/// <summary>Ingredients needed for the dinners being reviewed.</summary>
/// <param name="Lines">Distinct ingredient lines in the order they were first seen.</param>
/// <param name="Missing">Dinner names that do not match a saved recipe.</param>
/// <param name="Nights">How many dinners matched a saved recipe.</param>
public sealed record ShoppingList(IReadOnlyList<ShoppingLine> Lines, IReadOnlyList<string> Missing, int Nights);
