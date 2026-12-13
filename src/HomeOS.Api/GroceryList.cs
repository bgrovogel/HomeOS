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
}
