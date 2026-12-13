using System.Globalization;

namespace HomeOS.Api;

internal static class ChoreEndpoints
{
    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder chores = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/chores"));
        chores.MapPost("/{id}/complete", Complete).WithSummary("Complete a chore and award its points once")
            .Produces(204).ProducesProblem(400).Produces(404);
        chores.MapGet("/agenda", Get)
            .WithSummary("Read the chore schedule for a local date")
            .Produces<ChoreOccurrence[]>()
            .ProducesProblem(400);
    }

    private static IResult Complete(string id, ChoreCompletionRequest request, ChoreLedger ledger) =>
        ledger.Complete(id, request.Day) switch
        {
            ChoreCompletionResult.Completed => Results.NoContent(),
            ChoreCompletionResult.Missing => Results.NotFound(),
            _ => Results.Problem(statusCode: 400, title: "This chore cannot be completed on the selected day."),
        };

    private static IResult Get(ChoreAgenda agenda, string? day, string? owner)
    {
        owner ??= "Everyone";
        if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly date)
            || string.IsNullOrWhiteSpace(owner) || owner.Length > 100)
            return Results.Problem(statusCode: 400, title: "Choose a valid chore date and profile name.");

        return Results.Ok(agenda.ForDay(date, owner));
    }
}
