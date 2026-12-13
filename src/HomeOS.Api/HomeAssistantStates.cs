using HomeOS.Core;
using System.Globalization;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Validates and reads the Home Assistant /api/states response.</summary>
internal static class HomeAssistantStates
{
    internal static async Task<EntityState[]> ParseAsync(Stream body, CancellationToken token)
    {
        using JsonDocument document = await JsonDocument.ParseAsync(body, cancellationToken: token);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
            throw new InvalidDataException("Home Assistant states must be a list.");
        return [.. document.RootElement.EnumerateArray().Select(Entity)];
    }

    private static EntityState Entity(JsonElement item)
    {
        if (item.ValueKind != JsonValueKind.Object || Text(item, "entity_id") is not { } id || Text(item, "state") is not { } state)
            throw new InvalidDataException("Each Home Assistant state needs an entity_id and a state.");
        if (!item.TryGetProperty("attributes", out JsonElement attributes)) return new(id, state, new EntityAttributes());
        if (attributes.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("Home Assistant attributes must be an object.");
        return new(id, state, new EntityAttributes(Text(attributes, "friendly_name"), Text(attributes, "unit_of_measurement"),
            Temperature(attributes), Text(attributes, "temperature_unit"), Features(attributes)));
    }

    private static string? Text(JsonElement owner, string name) =>
        owner.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string? Temperature(JsonElement attributes)
    {
        if (!attributes.TryGetProperty("temperature", out JsonElement value)) return null;
        return value.ValueKind switch
        {
            JsonValueKind.Number => value.GetDouble().ToString(CultureInfo.InvariantCulture),
            JsonValueKind.String => value.GetString(),
            JsonValueKind.Null => null,
            _ => value.GetRawText()
        };
    }

    private static long Features(JsonElement attributes) =>
        attributes.TryGetProperty("supported_features", out JsonElement value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetInt64(out long features) ? features : 0;
}
