using System.Globalization;

namespace HomeOS.Api;

internal static class ChoreEndpoints
{
    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder chores = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/chores"));
        chores.MapGet("", (ChoreLibrary library) => library.List()).WithSummary("List chores available for editing");
        chores.MapGet("/{id}", (string id, ChoreLibrary library) => library.List().FirstOrDefault(item => item.Id == id) is { } item
            ? Results.Ok(item) : Results.NotFound());
        chores.MapPost("", (ChoreDraft draft, ChoreLibrary library) => library.Change(null, draft)).WithSummary("Add a chore");
        chores.MapPut("/{id}", (string id, ChoreDraft draft, ChoreLibrary library) => library.Change(id, draft)).WithSummary("Edit a chore schedule");
        chores.MapDelete("/{id}", (string id, ChoreLibrary library) => library.Change(id, null)).WithSummary("Remove a chore schedule");
        chores.MapPost("/{id}/complete", Complete).WithSummary("Complete a chore and award its points once")
            .Produces(204).ProducesProblem(400).Produces(404);
        chores.MapDelete("/{id}/complete", Undo).WithSummary("Undo a chore completion")
            .Produces(204).ProducesProblem(400).ProducesProblem(409);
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

    private static IResult Undo(string id, string? day, ChoreLedger ledger)
    {
        if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly date))
            return Results.Problem(statusCode: 400, title: "Choose a valid chore date.");
        return ledger.Undo(id, date) == ChoreCompletionResult.Spent
            ? Results.Problem(statusCode: 409, title: "Undo the related reward redemption before removing these points.")
            : Results.NoContent();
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
