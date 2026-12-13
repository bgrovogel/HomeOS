namespace HomeOS.Core;

/// <summary>One ingredient line gathered from the planned dinners.</summary>
/// <param name="Name">The first spelling of the ingredient, including its quantity.</param>
/// <param name="Uses">How many planned recipes included the same line.</param>
public sealed record ShoppingLine(string Name, int Uses);
