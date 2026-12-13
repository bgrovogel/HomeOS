using HomeOS.Api.Contracts;
using HomeOS.Core;
using Microsoft.EntityFrameworkCore;
using System.Globalization;

namespace HomeOS.Api;

internal static class CommandEndpoints
{
    internal const string MoveHelp = "Choose Edit beside a local event in Calendar. Imported events are read-only.";
    internal const string SeriesHelp = "Choose Edit in Calendar to move a series or an appointment with an end time.";

    internal static void Map(WebApplication app)
    {
        app.MapPost("/api/v1/assistant/commands", Interpret)
            .WithSummary("Interpret a typed or spoken command without changing household data")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(16_000))
            .Produces<CommandReply>().ProducesProblem(StatusCodes.Status400BadRequest);
    }

    private static IResult Interpret(CommandRequest? request, CalendarDatabase store)
    {
        if (request?.Text is not { Length: <= 500 } text || text.Trim().Length == 0
            || !DateOnly.TryParseExact(request.Today, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly today)
            || today.Year == 9999)
        {
            return Results.Problem(statusCode: 400, title: "Send a command of up to 500 characters and the screen's date.");
        }

        CommandIntent intent = CommandInterpreter.Interpret(text, today);
        return Results.Ok(intent.Kind switch
        {
            CommandKind.Timer => new CommandReply("timer", Seconds: intent.Seconds, Name: intent.TimerName),
            CommandKind.Groceries => new CommandReply("groceries", Items: [.. intent.Items]),
            CommandKind.NewEvent => new CommandReply("review", Action: "create",
                Draft: new AppointmentDraft(intent.EventName!, "Family", intent.Day!.Value, intent.Time, null, "None", null, null, null)),
            CommandKind.MoveEvent => Move(intent, store),
            _ => new CommandReply("message", intent.Message),
        });
    }

    private static CommandReply Move(CommandIntent intent, CalendarDatabase store)
    {
        (StoredAppointment Row, AppointmentDraft Draft)[] matches = store.Rows.AsNoTracking().AsEnumerable()
            .Select(row => (row, CalendarDatabase.Decode(row).Draft))
            .Where(item => string.Equals(item.Draft.Name, intent.EventName, StringComparison.OrdinalIgnoreCase))
            .Take(2).ToArray();
        if (matches.Length != 1) return new CommandReply("message", MoveHelp);
        (StoredAppointment row, AppointmentDraft draft) = matches[0];
        if (draft.Repeat != nameof(RepeatPattern.None) || draft.End is not null) return new CommandReply("message", SeriesHelp);
        if (intent.Day is not { } day) return new CommandReply("message", CommandInterpreter.Examples);
        return new CommandReply("review", Action: "move", Id: row.Id, Tag: row.Tag,
            Draft: draft with { Day = day, Time = intent.Time ?? draft.Time });
    }
}
