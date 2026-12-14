using Microsoft.Data.Sqlite;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

internal sealed class RewardCatalog(HostingProfile profile, TimeProvider clock)
{
    internal RewardPanel? Board(string owner)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction(deferred: true);
        var sections = new HouseholdSections(connection, profile.Household);
        if (!KnownOwner(sections, transaction, owner)) return null;
        HouseholdPointsEntry[] entries = ChoreAgenda.Read<HouseholdPointsEntry>(sections.Read("ledger", transaction));
        return new RewardPanel(ChoreLedger.Balance(entries, owner), ChoreAgenda.Read<RewardOffer>(sections.Read("rewards", transaction)),
            entries.Where(entry => entry.Person == owner).Reverse().ToArray());
    }

    internal IResult Change(string? id, RewardDraft? draft)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        JsonArray records = Records(sections.Read("rewards", transaction));
        JsonObject? current = id is null ? null : records.OfType<JsonObject>().FirstOrDefault(row => row["id"]?.GetValue<string>() == id);
        if (id is not null && current is null) return Results.NotFound();
        RewardOffer? offer = draft?.Build(id ?? Guid.NewGuid().ToString("N"));
        if (draft is not null && offer is null) return Results.Problem(statusCode: 400, title: "Choose a valid reward name and point cost.");

        Apply(records, current, offer);
        sections.SaveOwnedSection("rewards", records.ToJsonString(), transaction);
        transaction.Commit();
        return id is null && offer is not null
            ? Results.Created($"/api/v1/household/rewards/{offer.Id}", offer)
            : Results.NoContent();
    }

    private static void Apply(JsonArray records, JsonObject? current, RewardOffer? offer)
    {
        if (offer is null)
        {
            if (current is not null) records.Remove(current);
            return;
        }

        JsonNode? replacement = JsonSerializer.SerializeToNode(offer, JsonSerializerOptions.Web);
        if (current is null) records.Add(replacement);
        else records[records.IndexOf(current)] = replacement;
    }

    internal IResult Redeem(string id, string? owner)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        if (owner is null || !KnownOwner(sections, transaction, owner))
            return Results.Problem(statusCode: 400, title: "Choose a household profile.");
        RewardOffer? reward = ChoreAgenda.Read<RewardOffer>(sections.Read("rewards", transaction)).FirstOrDefault(offer => offer.Id == id);
        if (reward is null) return Results.NotFound();
        Section? ledger = sections.Read("ledger", transaction);
        if (reward.Points is < 1 or > 10_000 || ChoreLedger.Balance(ChoreAgenda.Read<HouseholdPointsEntry>(ledger), owner) < reward.Points)
            return Results.Problem(statusCode: 409, title: "This profile does not have enough points for the reward.");

        JsonArray entries = Records(ledger);
        DateOnly today = profile.Samples ? new DateOnly(2028, 2, 29) : DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        entries.Add(JsonSerializer.SerializeToNode(new { id = Guid.NewGuid().ToString("N"), reward = reward.Id, name = reward.Name, points = -reward.Points, person = owner, day = today }));
        sections.SaveOwnedSection("ledger", entries.ToJsonString(), transaction);
        transaction.Commit();
        return Results.NoContent();
    }

    internal bool Refund(string id)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        Section? ledger = sections.Read("ledger", transaction);
        HouseholdPointsEntry[] entries = ChoreAgenda.Read<HouseholdPointsEntry>(ledger);
        int index = Array.FindIndex(entries, entry => entry.Id == id && entry.Job is null && entry.Points < 0);
        if (index < 0) return false;

        JsonArray records = Records(ledger);
        records.RemoveAt(index);
        sections.SaveOwnedSection("ledger", records.ToJsonString(), transaction);
        transaction.Commit();
        return true;
    }

    private bool KnownOwner(HouseholdSections sections, SqliteTransaction transaction, string owner) =>
        owner == "Family" || ProfileCatalog.ReadNames(sections.Read("people", transaction)?.Payload, profile.Samples).Contains(owner, StringComparer.Ordinal);

    private static JsonArray Records(Section? section) => JsonNode.Parse(section?.Payload ?? "[]")?.AsArray() ?? [];
}
