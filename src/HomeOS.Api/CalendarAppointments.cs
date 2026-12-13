using HomeOS.Core;

namespace HomeOS.Api;

internal sealed class CalendarAppointments(CalendarDatabase store)
{
    private const string Path = "/api/v1/calendar/appointments";

    public static void Map(WebApplication app)
    {
        RouteGroupBuilder routes = HouseholdWriteGate.SerializeWrites(app.MapGroup(Path));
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
        StoredAppointment? row = store.Rows.SingleOrDefault(item => item.Id == id);
        if (row is null) return Results.NotFound();
        response.Headers.ETag = row.Tag;
        return Results.Ok(CalendarDatabase.Decode(row).Draft);
    }

    private static IResult Invalid() => Results.Problem(statusCode: 400, title: "Invalid appointment or occurrence.");

    private IResult Create(AppointmentDraft draft, HttpResponse response)
    {
        if (draft.Person != "Family" && !store.Owners().Contains(draft.Person, StringComparer.Ordinal)) return Invalid();
        Appointment? item = draft.Build(Guid.NewGuid().ToString("N"));
        return item is null ? Invalid() : Add(item, draft, response);
    }

    private IResult Add(Appointment item, AppointmentDraft draft, HttpResponse response)
    {
        StoredAppointment row = store.Insert(item, draft);
        store.SaveChanges();
        response.Headers.ETag = row.Tag;
        return Results.Created($"{Path}/{item.Id}", draft);
    }

    private IResult Change(string id, DateOnly? occurrence, AppointmentDraft? draft, HttpContext context)
    {
        StoredAppointment? row = store.Rows.SingleOrDefault(entry => entry.Id == id);
        if (row is null) return Results.NotFound();
        string tag = context.Request.Headers.IfMatch.ToString();
        if (tag.Length == 0) return Results.StatusCode(428);
        if (tag != row.Tag) return Results.StatusCode(412);

        if (draft is not null && draft.Person != "Family" && !store.Owners().Contains(draft.Person, StringComparer.Ordinal)) return Invalid();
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
                store.Rows.Remove(row);
            }
            else
            {
                Appointment? item = draft.Build(id, schedule.Skipped);
                if (item is null) return Invalid();
                CalendarDatabase.Replace(row, item, draft);
                store.SaveChanges();
                context.Response.Headers.ETag = row.Tag;
                return Results.Ok(draft);
            }

            store.SaveChanges();
            return Results.NoContent();
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException)
        {
            return Results.StatusCode(412);
        }
    }
}
