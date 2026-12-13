using Microsoft.Data.Sqlite;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

internal static class StagedProfileReferences
{
    internal static void Transfer(HouseholdSections sections, SqliteTransaction transaction, string previous, string next, bool removing)
    {
        foreach (string name in new[] { "events", "chores", "ledger" })
        {
            if (Read(sections, name, transaction) is JsonArray records && RenameProperties(records, "person", previous, next))
                sections.SaveProfileSection(name, records.ToJsonString(), transaction);
        }

        if (Read(sections, "feedOwners", transaction) is JsonObject owners && RenameOwners(owners, previous, next))
            sections.SaveProfileSection("feedOwners", owners.ToJsonString(), transaction);

        JsonNode? colors = Read(sections, "profileColors", transaction);
        if (colors is not null && UpdateColors(colors, previous, next, removing))
            sections.SaveProfileSection("profileColors", colors.ToJsonString(), transaction);
    }

    private static JsonNode? Read(HouseholdSections sections, string name, SqliteTransaction transaction) =>
        JsonNode.Parse(sections.Read(name, transaction)?.Payload ?? "null");

    private static bool RenameProperties(JsonArray records, string property, string previous, string next)
    {
        JsonObject[] matches = records.OfType<JsonObject>().Where(record => Matches(record[property], previous)).ToArray();
        foreach (JsonObject record in matches) record[property] = next;
        return matches.Length != 0;
    }

    private static bool RenameOwners(JsonObject owners, string previous, string next)
    {
        string[] keys = owners.Where(entry => Matches(entry.Value, previous)).Select(entry => entry.Key).ToArray();
        foreach (string key in keys) owners[key] = next;
        return keys.Length != 0;
    }

    private static bool UpdateColors(JsonNode colors, string previous, string next, bool removing)
    {
        if (colors is JsonObject map && map.TryGetPropertyValue(previous, out JsonNode? color))
        {
            map.Remove(previous);
            if (!removing) map[next] = color;
            return true;
        }

        if (colors is not JsonArray records) return false;
        if (!removing) return RenameProperties(records, "name", previous, next);
        JsonObject[] matches = records.OfType<JsonObject>().Where(record => Matches(record["name"], previous)).ToArray();
        foreach (JsonObject record in matches) records.Remove(record);
        return matches.Length != 0;
    }

    private static bool Matches(JsonNode? node, string name) =>
        node is JsonValue value && value.TryGetValue(out string? text) && text == name;
}
