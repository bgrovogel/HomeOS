using Microsoft.Data.Sqlite;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

/// <summary>Opt-in layout sharing on the current household hub, separate from pairing and live data.</summary>
internal static class DashboardLayoutEndpoints
{
    private const string SectionName = "dashboardLayouts";

    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder routes = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/layouts"));
        routes.MapGet("", DirectoryFor).WithSummary("Identify this display and the available layout profiles");
        routes.MapGet("/{owner}", (string owner, HttpContext context, HostingProfile host, ProfileCatalog catalog) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            return Access(owner, host, catalog, null);
        })
            .WithSummary("Read one profile's shared dashboard layouts");
        routes.MapPut("/{owner}", Put).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(512_000))
            .WithSummary("Share dashboard layouts if the previously read revision still matches");
    }

    private static IResult DirectoryFor(HttpContext context, HostingProfile host, ProfileCatalog catalog)
    {
        var device = context.Items[typeof(PairedDevice)] as PairedDevice;
        string scope = $"{host.Household:N}:{device?.Id:N}";
        string screen = host.Samples ? "preview" : Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(scope)));
        var profiles = catalog.List().Select(member => new { member.Id, member.Name });
        context.Response.Headers.CacheControl = "private, no-store";
        return Results.Ok(new { screen, label = device?.Name ?? "This browser", profiles });
    }

    private static IResult Put(string owner, JsonObject body, HostingProfile host, ProfileCatalog catalog) =>
        SharedLayoutRules.Accepts(body) ? Access(owner, host, catalog, body) :
            Results.Problem(statusCode: 400, title: "Check the dashboard names, widgets and layout version.");

    private static IResult Access(string owner, HostingProfile host, ProfileCatalog catalog, JsonObject? update)
    {
        using var connection = new SqliteConnection(host.Connection);
        connection.Open();
        using SqliteTransaction transaction = connection.BeginTransaction(deferred: update is null);
        var sections = new HouseholdSections(connection, host.Household);
        if (!catalog.Read(sections, transaction).Any(member => member.Id == owner)) return Results.NotFound();
        JsonObject directory = Read(sections, transaction);
        JsonObject current = directory[owner] as JsonObject ?? new JsonObject { ["revision"] = "", ["boards"] = new JsonArray() };
        if (update is null) return Results.Ok(current);
        if (!JsonNode.DeepEquals(update["revision"], current["revision"]))
            return Results.Problem(statusCode: 409, title: "Another display updated this layout. Read it again before saving.");
        update["revision"] = Guid.NewGuid().ToString("N");
        directory[owner] = update;
        sections.SaveOwnedSection(SectionName, directory.ToJsonString(), transaction);
        transaction.Commit();
        return Results.Ok(update);
    }

    internal static void Forget(HouseholdSections sections, SqliteTransaction transaction, string owner)
    {
        JsonObject directory = Read(sections, transaction);
        if (directory.Remove(owner)) sections.SaveOwnedSection(SectionName, directory.ToJsonString(), transaction);
    }

    private static JsonObject Read(HouseholdSections sections, SqliteTransaction transaction) =>
        JsonNode.Parse(sections.Read(SectionName, transaction)?.Payload ?? "{}")?.AsObject() ?? [];
}
