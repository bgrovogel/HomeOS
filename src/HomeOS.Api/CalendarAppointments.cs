using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record AppointmentDraft(string Name, string Person, DateOnly Day, TimeOnly? Time,
    TimeOnly? End, string Repeat, DateOnly? Until, string? Location, string? Notes)
{
    internal Appointment? Build(string id, IReadOnlySet<DateOnly>? skipped = null)
    {
        if (string.IsNullOrWhiteSpace(Name) || Name.Length > 200 || string.IsNullOrWhiteSpace(Person)
            || Day.Year is 1 or 9999 || Until < Day || End.HasValue && (!Time.HasValue || End <= Time)
            || Location?.Length > 250 || Notes?.Length > 4000 || Time?.Ticks % TimeSpan.TicksPerMinute > 0
            || End?.Ticks % TimeSpan.TicksPerMinute > 0
            || !Enum.TryParse<RepeatPattern>(Repeat, out RepeatPattern pattern) || pattern.ToString() != Repeat
            || !Enum.IsDefined(pattern) || pattern == RepeatPattern.None && Until.HasValue)
        {
            return null;
        }

        var schedule = new Recurrence(Day, pattern, Until);
        if (!schedule.OccursOn(Day)) return null;
        return new Appointment(id, Name, Person, Time, schedule with { Skipped = skipped });
    }
}

internal sealed class CalendarAppointments(CalendarDatabase db)
{
    private const string Path = "/api/v1/calendar/appointments";

    public static void Map(WebApplication app)
    {
        RouteGroupBuilder routes = app.MapGroup(Path);
        routes.MapGet("/{id}", (CalendarAppointments store, string id, HttpContext context) =>
            store.Read(id, context.Response));
        routes.MapPost("", (CalendarAppointments store, AppointmentDraft draft, HttpContext context) =>
            store.Create(draft, context.Response));
        routes.MapPut("/{id}", (CalendarAppointments store, string id, DateOnly? occurrence, AppointmentDraft draft, HttpContext context) =>
            store.Change(id, occurrence, draft, context));
        routes.MapDelete("/{id}", (CalendarAppointments store, string id, DateOnly? occurrence, HttpContext context) =>
            store.Change(id, occurrence, null, context));
    }

    private IResult Read(string id, HttpResponse response)
    {
        StoredAppointment? row = db.Rows.SingleOrDefault(item => item.Id == id);
        if (row is null) return Results.NotFound();
        response.Headers.ETag = row.Tag;
        return Results.Ok(CalendarDatabase.Decode(row).Draft);
    }

    private static IResult Invalid() => Results.Problem(statusCode: 400, title: "Invalid appointment or occurrence.");

    private IResult Create(AppointmentDraft draft, HttpResponse response)
    {
        if (draft.Person != "Family" && !db.Owners().Contains(draft.Person, StringComparer.Ordinal)) return Invalid();
        Appointment? item = draft.Build(Guid.NewGuid().ToString("N"));
        return item is null ? Invalid() : Add(item, draft, response);
    }

    private IResult Add(Appointment item, AppointmentDraft draft, HttpResponse response)
    {
        StoredAppointment row = db.Insert(item, draft);
        db.SaveChanges();
        response.Headers.ETag = row.Tag;
        return Results.Created($"{Path}/{item.Id}", draft);
    }

    private IResult Change(string id, DateOnly? occurrence, AppointmentDraft? draft, HttpContext context)
    {
        StoredAppointment? row = db.Rows.SingleOrDefault(entry => entry.Id == id);
        if (row is null) return Results.NotFound();
        string tag = context.Request.Headers.IfMatch.ToString();
        if (tag.Length == 0) return Results.StatusCode(428);
        if (tag != row.Tag) return Results.StatusCode(412);

        if (draft is not null && draft.Person != "Family" && !db.Owners().Contains(draft.Person, StringComparer.Ordinal)) return Invalid();
        SavedDraft current = CalendarDatabase.Decode(row);
        Appointment original = current.Restore(id);
        Recurrence schedule = original.Schedule;

        try
        {
            if (occurrence is { } day)
            {
                if (schedule.Pattern == RepeatPattern.None || !schedule.OccursOn(day)) return Invalid();
                Appointment? detached = draft?.Build(Guid.NewGuid().ToString("N"));
                if (draft is not null && detached?.Schedule.Pattern != RepeatPattern.None) return Invalid();
                HashSet<DateOnly> skipped = current.Skipped.ToHashSet();
                skipped.Add(day);
                Appointment updated = original with { Schedule = schedule with { Skipped = skipped } };
                CalendarDatabase.Replace(row, updated, current.Draft);
                // Save the skip and detached entry in a single EF transaction.
                if (draft is not null) return Add(detached!, draft, context.Response);
            }
            else if (draft is null)
            {
                db.Rows.Remove(row);
            }
            else
            {
                Appointment? item = draft.Build(id, schedule.Skipped);
                if (item is null) return Invalid();
                CalendarDatabase.Replace(row, item, draft);
                db.SaveChanges();
                context.Response.Headers.ETag = row.Tag;
                return Results.Ok(draft);
            }

            db.SaveChanges();
            return Results.NoContent();
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException)
        {
            return Results.StatusCode(412);
        }
    }
}
