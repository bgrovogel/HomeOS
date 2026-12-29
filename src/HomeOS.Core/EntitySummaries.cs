using System.Globalization;

namespace HomeOS.Core;

/// <summary>Groups and formats Home Assistant states the same way as the legacy dashboard.</summary>
public static class EntitySummaries
{
    private const long StreamFeature = 2;


    /// <summary>Returns the supported entities, grouped and sorted for display.</summary>
    /// <param name="states">The Home Assistant state list.</param>
    public static IReadOnlyList<EntitySummary> Summarize(IEnumerable<EntityState> states)
    {
        CompareInfo compare = CultureInfo.InvariantCulture.CompareInfo;
        Dictionary<string, string> groups = DomainGroups();
        return states.Select(state => Summarize(state, groups)).OfType<EntitySummary>()
            .OrderBy(entry => entry.Group, StringComparer.Ordinal)
            .ThenBy(entry => entry.Name, compare.GetStringComparer(CompareOptions.None))
            .ToArray();
    }

    private static EntitySummary? Summarize(EntityState state, Dictionary<string, string> groups)
    {
        string domain = state.EntityId.Split('.')[0];
        if (!groups.TryGetValue(domain, out string? group)) return null;
        if (domain is "sensor" or "binary_sensor" && SystemEntity(state.EntityId)) group = "System";
        EntityAttributes attributes = state.Attributes;
        // A name reaches the browser, and camera identifiers may not.
        string fallback = domain == "camera" ? "Unnamed camera" : state.EntityId;
        string name = string.IsNullOrEmpty(attributes.FriendlyName) ? fallback : attributes.FriendlyName;
        string value = Value(domain, state.State, attributes);
        return new EntitySummary(name, value, group, state.EntityId,
            domain == "camera" && (attributes.SupportedFeatures & StreamFeature) != 0);
    }

    // Built per call rather than in a static initializer so mutation testing can attribute each entry to a test.
    private static Dictionary<string, string> DomainGroups() => new(StringComparer.Ordinal)
    {
        ["media_player"] = "Media",
        ["remote"] = "Media",
        ["camera"] = "Cameras",
        ["device_tracker"] = "Network",
        ["vacuum"] = "Cleaning",
        ["light"] = "Lights",
        ["switch"] = "Switches",
        ["lock"] = "Locks",
        ["cover"] = "Covers",
        ["climate"] = "Climate",
        ["weather"] = "Weather",
        ["fan"] = "Climate",
        ["humidifier"] = "Climate",
        ["binary_sensor"] = "Sensors",
        ["sensor"] = "Sensors",
        ["number"] = "Settings",
        ["select"] = "Settings",
    };

    private static bool SystemEntity(string entityId)
    {
        string objectId = entityId[(entityId.IndexOf('.', StringComparison.Ordinal) + 1)..];
        return objectId.StartsWith("sun_", StringComparison.Ordinal) || objectId.StartsWith("backup_", StringComparison.Ordinal);
    }

    private static string Value(string domain, string state, EntityAttributes attributes)
    {
        if (domain == "weather" && attributes.Temperature is not null)
            return $"{state} · {attributes.Temperature}{attributes.TemperatureUnit}";
        return string.IsNullOrEmpty(attributes.UnitOfMeasurement) ? state : $"{state} {attributes.UnitOfMeasurement}";
    }
}
