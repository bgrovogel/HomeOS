namespace HomeOS.Core;

/// <summary>The category, display name and state shown for one entity on the dashboard.</summary>
/// <param name="Name">The display name.</param>
/// <param name="Value">The formatted state.</param>
/// <param name="Group">The dashboard category.</param>
/// <param name="Camera">The camera entity identifier, only for cameras.</param>
/// <param name="Native">Whether the camera supports native streaming.</param>
public sealed record EntitySummary(string Name, string Value, string Group, string? Camera = null, bool Native = false);
