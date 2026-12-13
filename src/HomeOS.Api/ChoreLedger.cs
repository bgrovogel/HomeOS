using Microsoft.Data.Sqlite;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

internal sealed class ChoreLedger(HostingProfile profile, TimeProvider clock)
{
    internal ChoreCompletionResult Complete(string id, DateOnly day)
    {
        DateOnly today = profile.Samples ? new DateOnly(2028, 2, 29) : DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        if (day > today) return ChoreCompletionResult.Unavailable;

        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        HouseholdChore? chore = ChoreAgenda.Read<HouseholdChore>(sections.Read("chores", transaction)).FirstOrDefault(item => item.Id == id);
        if (chore is null) return ChoreCompletionResult.Missing;
        if (chore.Points is < 1 or > 10_000 || !chore.Due(day)) return ChoreCompletionResult.Unavailable;

        Section? ledger = sections.Read("ledger", transaction);
        if (ChoreAgenda.Read<HouseholdPointsEntry>(ledger).Any(entry => entry.Job == id && entry.Day == day))
            return ChoreCompletionResult.Completed;

        JsonArray records = JsonNode.Parse(ledger?.Payload ?? "[]")?.AsArray() ?? [];
        records.Add(JsonSerializer.SerializeToNode(new
        {
            id = Guid.NewGuid().ToString("N"),
            job = chore.Id,
            name = chore.Name,
            person = chore.Person,
            points = chore.Points,
            day,
        }));
        sections.SaveOwnedSection("ledger", records.ToJsonString(), transaction);
        transaction.Commit();
        return ChoreCompletionResult.Completed;
    }
    internal ChoreCompletionResult Undo(string id, DateOnly day)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        Section? ledger = sections.Read("ledger", transaction);
        HouseholdPointsEntry[] entries = ChoreAgenda.Read<HouseholdPointsEntry>(ledger);
        int index = Array.FindIndex(entries, entry => entry.Job == id && entry.Day == day);
        if (index < 0) return ChoreCompletionResult.Completed;

        HouseholdPointsEntry completed = entries[index];
        if (Balance(entries, completed.Person) < completed.Points) return ChoreCompletionResult.Spent;

        JsonArray records = JsonNode.Parse(ledger!.Payload)!.AsArray();
        records.RemoveAt(index);
        sections.SaveOwnedSection("ledger", records.ToJsonString(), transaction);
        transaction.Commit();
        return ChoreCompletionResult.Completed;
    }

    internal static long Balance(HouseholdPointsEntry[] entries, string? owner) =>
        entries.Where(entry => entry.Person == owner).Sum(entry => (long)entry.Points);
}
