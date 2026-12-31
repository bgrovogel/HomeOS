using System.Text.Json.Nodes;

namespace HomeOS.Api;

/// <summary>Bound the shared wire format to dashboard presentation. Never accept widget storage or pairing material.</summary>
internal static class SharedLayoutRules
{
    private static readonly HashSet<string> Widgets = new(StringComparer.Ordinal)
    {
        "Import preview", "Calendar", "Chores today", "Reward points", "Groceries left", "Tonight's dinner", "Device states", "Device favorites", "House & weather", "Cameras",
    };
    private static readonly HashSet<string> Appearance = new(StringComparer.Ordinal)
    {
        "shape", "corners", "padding", "font", "color", "density", "action", "heading", "icon", "shortcut",
    };

    internal static bool Accepts(JsonObject request)
    {
        if (request.Count != 2 || Text(request["revision"]) is not { Length: <= 32 }) return false;
        if (request["boards"] is not JsonArray { Count: >= 1 and <= 12 } boards) return false;
        var identities = new HashSet<int>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (JsonNode? entry in boards)
        {
            if (entry is not JsonObject board || !Board(board, identities, names)) return false;
        }
        return true;
    }

    private static bool ValidName(string? name, HashSet<string> names) =>
        name is { Length: > 0 and <= 40 } && !string.IsNullOrWhiteSpace(name)
            && !name.Any(char.IsControl) && names.Add(name.Trim());

    private static bool Board(JsonObject board, HashSet<int> identities, HashSet<string> names)
    {
        if (board.Count != 4 || !Integer(board["id"], int.MaxValue, out int id) || !identities.Add(id)) return false;
        if (!ValidName(Text(board["name"]), names)) return false;
        if (Text(board["spacing"]) is not ("compact" or "comfortable" or "spacious")) return false;
        if (board["tiles"] is not JsonArray { Count: >= 1 and <= 24 } tiles) return false;
        var slots = new HashSet<(string Type, int Copy)>();
        return tiles.All(item => item is JsonObject tile && Widget(tile, slots))
            && Widgets.All(type => slots.Contains((type, 0)));
    }

    private static bool Widget(JsonObject tile, HashSet<(string Type, int Copy)> slots)
    {
        if (tile.Count != 6 || Text(tile["type"]) is not string type || !Widgets.Contains(type)) return false;
        if (!Integer(tile["copy"], 24, out int copy) || !slots.Add((type, copy))) return false;
        return Size(tile) && Content(tile);
    }

    private static bool Size(JsonObject tile)
    {
        return Text(tile["width"]) is "full" or "compact"
            && Text(tile["height"]) is "auto" or "short" or "tall";
    }

    private static bool Content(JsonObject tile) =>
        tile["visible"] is JsonValue flag && flag.TryGetValue(out bool _)
            && tile["style"] is JsonObject style && style.All(Setting);

    private static bool Setting(KeyValuePair<string, JsonNode?> property) =>
        Appearance.Contains(property.Key) && Text(property.Value) is { Length: <= 48 };

    private static bool Integer(JsonNode? node, int maximum, out int value)
    {
        value = 0;
        return node is JsonValue number && number.TryGetValue(out value) && value >= 0 && value <= maximum;
    }

    private static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue(out string? text) ? text : null;
}
