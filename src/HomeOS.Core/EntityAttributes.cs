namespace HomeOS.Core;

/// <summary>The Home Assistant state attributes used by the device summary.</summary>
/// <param name="FriendlyName">The display name, when Home Assistant supplies one.</param>
/// <param name="UnitOfMeasurement">The unit appended to the state, when present.</param>
/// <param name="Temperature">The weather temperature as text, when present.</param>
/// <param name="TemperatureUnit">The weather temperature unit, when present.</param>
/// <param name="SupportedFeatures">The entity's supported feature bit mask.</param>
public sealed record EntityAttributes(
    string? FriendlyName = null,
    string? UnitOfMeasurement = null,
    string? Temperature = null,
    string? TemperatureUnit = null,
    long SupportedFeatures = 0);
