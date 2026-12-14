namespace HomeOS.Core;

/// <summary>One entity from the Home Assistant state list.</summary>
/// <param name="EntityId">The Home Assistant entity identifier, such as light.porch.</param>
/// <param name="State">The raw state text.</param>
/// <param name="Attributes">The attributes used for naming and formatting.</param>
public sealed record EntityState(string EntityId, string State, EntityAttributes Attributes);
