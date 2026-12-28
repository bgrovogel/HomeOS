using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace HomeOS.Api;

internal sealed class GroceryList(HostingProfile profile)
{
    internal GroceryItem[] Read(HttpResponse response)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        var sections = new HouseholdSections(connection, profile.Household);
        Section? current = sections.Read("items");
        response.Headers.ETag = Tag(current?.Revision ?? 0);
        response.Headers.CacheControl = "no-store";
        return ChoreAgenda.Read<GroceryItem>(current);
    }

    internal IResult Replace(GroceryItem?[] proposed, HttpContext context)
    {
        string expected = context.Request.Headers.IfMatch.ToString();
        if (expected.Length == 0) return Results.StatusCode(428);
        GroceryItem[]? items = Normalize(proposed);
        if (items is null)
            return Results.Problem(statusCode: 400, title: "Use unique grocery names of 1 to 240 characters and up to 1000 items.");

        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        long revision = sections.Read("items", transaction)?.Revision ?? 0;
        if (expected != Tag(revision)) return Results.StatusCode(412);

        sections.SaveOwnedSection("items", JsonSerializer.Serialize(items, JsonSerializerOptions.Web), transaction);
        transaction.Commit();
        context.Response.Headers.ETag = Tag(revision + 1);
        return Results.NoContent();
    }

    internal IResult Add(GroceryNames? proposed, HttpContext context)
    {
        string expected = context.Request.Headers.IfMatch.ToString();
        if (expected.Length == 0) return Results.StatusCode(428);
        if (proposed?.Names is not { Length: > 0 } names || names.Any(name => name is null) || names.All(string.IsNullOrWhiteSpace))
            return Results.Problem(statusCode: 400, title: "Add one or more grocery names of up to 240 characters.");

        var addition = new GroceryAddition(expected, names);
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        (GroceryWriteStatus status, string? tag) = TryAdd(new HouseholdSections(connection, profile.Household), transaction, addition);
        if (status == GroceryWriteStatus.Conflict) return Results.StatusCode(412);
        if (status == GroceryWriteStatus.Invalid)
            return Results.Problem(statusCode: 400, title: "Add one or more grocery names of up to 240 characters.");

        transaction.Commit();
        context.Response.Headers.ETag = tag;
        return Results.NoContent();
    }

    private static string Tag(long revision) => $"\"items-{revision}\"";

    private static GroceryItem[]? Normalize(GroceryItem?[] proposed)
    {
        if (proposed.Length > 1000) return null;
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        List<GroceryItem> normalized = [];
        foreach (GroceryItem? item in proposed)
        {
            if (item?.Name?.Trim() is not { Length: > 0 and <= 240 } name
                || name.Any(char.IsControl) || !names.Add(name))
                return null;

            normalized.Add(new GroceryItem(name, item.Done));
        }

        return normalized.ToArray();
    }

    internal static bool Acceptable(IReadOnlyList<string> names)
    {
        if (names.Count > 1000) return false;
        foreach (string entry in names)
        {
            string name = entry.Trim();
            if (name.Length == 0) continue;
            if (name.Length > 240 || name.Any(char.IsControl)) return false;
        }

        return true;
    }

    internal static (GroceryWriteStatus Status, string? Tag) TryAdd(
        HouseholdSections sections, SqliteTransaction transaction, GroceryAddition addition)
    {
        long revision = sections.Read("items", transaction)?.Revision ?? 0;
        string currentTag = $"\"items-{revision}\"";
        if (addition.Revision != currentTag) return (GroceryWriteStatus.Conflict, null);
        if (!Acceptable(addition.Names)) return (GroceryWriteStatus.Invalid, null);
        GroceryItem[] merged = Merge(ChoreAgenda.Read<GroceryItem>(sections.Read("items", transaction)), addition.Names);
        if (merged.Length > 1000) return (GroceryWriteStatus.Invalid, null);
        sections.SaveOwnedSection("items", JsonSerializer.Serialize(merged, JsonSerializerOptions.Web), transaction);
        return (GroceryWriteStatus.Saved, $"\"items-{revision + 1}\"");
    }

    internal static GroceryItem[] Merge(GroceryItem[] current, IReadOnlyList<string> names)
    {
        List<GroceryItem> result = [.. current];
        var positions = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (int index = 0; index < result.Count; index++) positions[result[index].Name] = index;
        foreach (string entry in names)
        {
            string name = entry.Trim();
            if (name.Length == 0) continue;
            if (!positions.TryGetValue(name, out int index))
            {
                positions[name] = result.Count;
                result.Add(new GroceryItem(name, false));
                continue;
            }

            GroceryItem existing = result[index];
            if (existing.Done) result[index] = existing with { Done = false };
        }

        return result.ToArray();
    }
}
