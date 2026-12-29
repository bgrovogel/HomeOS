namespace HomeOS.Core;

/// <summary>The category, display name and state shown for one entity on the dashboard.</summary>
/// <param name="Name">The display name.</param>
/// <param name="Value">The formatted state.</param>
/// <param name="Group">The dashboard category.</param>
/// <param name="EntityId">The Home Assistant entity identifier, which stays on the server.</param>
/// <param name="Native">Whether the camera supports native streaming.</param>
public sealed record EntitySummary(string Name, string Value, string Group, string EntityId, bool Native = false)
{
    /// <summary>The camera entity identifier, only for cameras.</summary>
    public string? Camera => Group == "Cameras" ? EntityId : null;
}
