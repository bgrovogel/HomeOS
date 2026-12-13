using System.Globalization;

namespace HomeOS.Api;

internal static class ChoreEndpoints
{
    internal static void Map(WebApplication app)
    {
        app.MapGet("/api/v1/household/chores/agenda", Get)
            .WithSummary("Read the chore schedule for a local date")
            .Produces<ChoreOccurrence[]>()
            .ProducesProblem(400);
    }

    private static IResult Get(ChoreAgenda agenda, string? day, string? owner)
    {
        owner ??= "Everyone";
        if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly date)
            || string.IsNullOrWhiteSpace(owner) || owner.Length > 100)
            return Results.Problem(statusCode: 400, title: "Choose a valid chore date and profile name.");

        return Results.Ok(agenda.ForDay(date, owner));
    }
}
