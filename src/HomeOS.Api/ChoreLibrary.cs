using Microsoft.Data.Sqlite;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

internal sealed class ChoreLibrary(HostingProfile profile)
{
    internal HouseholdChore[] List()
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        return ChoreAgenda.Read<HouseholdChore>(new HouseholdSections(connection, profile.Household).Read("chores"));
    }

    internal IResult Change(string? id, ChoreDraft? draft)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        JsonArray records = JsonNode.Parse(sections.Read("chores", transaction)?.Payload ?? "[]")?.AsArray() ?? [];
        JsonObject? current = id is null ? null : records.OfType<JsonObject>()
            .FirstOrDefault(record => record["id"]?.GetValue<string>() == id);
        if (id is not null && current is null) return Results.NotFound();

        HouseholdChore? item = null;
        if (draft is not null)
        {
            string[] owners = ProfileCatalog.ReadNames(sections.Read("people", transaction)?.Payload, profile.Samples);
            item = draft.Build(id ?? Guid.NewGuid().ToString("N"), owners);
            if (item is null) return Results.Problem(statusCode: 400, title: "Choose a valid chore name, owner, schedule and points.");
        }

        Apply(records, current, item);
        sections.SaveOwnedSection("chores", records.ToJsonString(), transaction);
        transaction.Commit();
        return id is null && item is not null ? Results.Created($"/api/v1/household/chores/{item.Id}", item) : Results.NoContent();
    }

    private static void Apply(JsonArray records, JsonObject? current, HouseholdChore? item)
    {
        if (item is null)
        {
            if (current is not null) records.Remove(current);
            return;
        }

        JsonNode? replacement = JsonSerializer.SerializeToNode(item, JsonSerializerOptions.Web);
        if (current is null) records.Add(replacement);
        else records[records.IndexOf(current)] = replacement;
    }
}
