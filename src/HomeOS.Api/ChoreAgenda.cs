using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace HomeOS.Api;

internal sealed class ChoreAgenda(HostingProfile profile)
{
    internal ChoreOccurrence[] ForDay(DateOnly day, string owner)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction(deferred: true);
        var sections = new HouseholdSections(connection, profile.Household);

        HouseholdChore[] chores = Read<HouseholdChore>(sections.Read("chores", transaction));
        HashSet<string> completed = Read<HouseholdPointsEntry>(sections.Read("ledger", transaction))
            .Where(entry => entry.Job is not null && entry.Day == day)
            .Select(entry => entry.Job!)
            .ToHashSet(StringComparer.Ordinal);
        return chores.Where(chore => Visible(chore, owner) && chore.Due(day))
            .Select(chore => new ChoreOccurrence(chore.Id, chore.Name, chore.Person, chore.Points, completed.Contains(chore.Id)))
            .ToArray();
    }

    private static bool Visible(HouseholdChore chore, string owner) =>
        owner == "Everyone" || chore.Person == "Family" || chore.Person == owner;

    internal static TItem[] Read<TItem>(Section? section) =>
        section is null ? [] : JsonSerializer.Deserialize<TItem[]>(section.Payload, JsonSerializerOptions.Web) ?? [];
}
