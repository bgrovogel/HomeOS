using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record AppointmentDraft(string Name, string Person, DateOnly Day, TimeOnly? Time,
    TimeOnly? End, string Repeat, DateOnly? Until, string? Location, string? Notes)
{
    internal Appointment? Build(string id, IReadOnlySet<DateOnly>? skipped = null)
    {
        if (string.IsNullOrWhiteSpace(Name) || Name.Length > 200 || Person is not ("Alex" or "Sam" or "Family")
            || Day.Year is 1 or 9999 || Until < Day || End.HasValue && (!Time.HasValue || End <= Time)
            || Location?.Length > 250 || Notes?.Length > 4000 || Time?.Ticks % TimeSpan.TicksPerMinute > 0
            || End?.Ticks % TimeSpan.TicksPerMinute > 0
            || !Enum.TryParse<RepeatPattern>(Repeat, out var pattern) || pattern.ToString() != Repeat
            || !Enum.IsDefined(pattern) || pattern == RepeatPattern.None && Until.HasValue)
        {
            return null;
        }

        var schedule = new Recurrence(Day, pattern, Until);
        if (!schedule.OccursOn(Day)) return null;
        return new Appointment(id, Name, Person, Time, schedule with { Skipped = skipped });
    }
}

// One disposable instance per preview host. The revision check and mutation share a lock.
internal sealed class PreviewAppointments
{
    private const string Path = "/api/v1/calendar/appointments";
    private sealed record Entry(Appointment Item, AppointmentDraft Draft)
    {
        public string Tag { get; } = $"\"{Guid.NewGuid():N}\"";
    }

    private readonly Lock gate = new();
    private readonly Dictionary<string, Entry> entries = PreviewAgenda.Seed.ToDictionary(
        item => item.Id,
        item => new Entry(item, new AppointmentDraft(item.Name, item.Person, item.Schedule.Start,
            item.Time, null, item.Schedule.Pattern.ToString(), item.Schedule.Until, null, null)));

    public Appointment[] Snapshot()
    {
        lock (gate) return entries.Values.Select(entry => entry.Item).ToArray();
    }

    public static void Map(WebApplication app)
    {
        var routes = app.MapGroup(Path);
        routes.MapGet("/{id}", (PreviewAppointments store, string id, HttpContext context) =>
            store.Read(id, context.Response));
        routes.MapPost("", (PreviewAppointments store, AppointmentDraft draft, HttpContext context) =>
            store.Create(draft, context.Response));
        routes.MapPut("/{id}", (PreviewAppointments store, string id, DateOnly? occurrence, AppointmentDraft draft, HttpContext context) =>
            store.Change(id, occurrence, draft, context));
        routes.MapDelete("/{id}", (PreviewAppointments store, string id, DateOnly? occurrence, HttpContext context) =>
            store.Change(id, occurrence, null, context));
    }

    private IResult Read(string id, HttpResponse response)
    {
        lock (gate)
        {
            if (!entries.TryGetValue(id, out var entry)) return Results.NotFound();
            response.Headers.ETag = entry.Tag;
            return Results.Ok(entry.Draft);
        }
    }

    private static IResult Invalid() => Results.Problem(statusCode: 400, title: "Invalid appointment or occurrence.");

    private IResult Create(AppointmentDraft draft, HttpResponse response)
    {
        var item = draft.Build(Guid.NewGuid().ToString("N"));
        if (item is null) return Invalid();
        lock (gate) return Add(item, draft, response);
    }

    private IResult Add(Appointment item, AppointmentDraft draft, HttpResponse response)
    {
        var entry = new Entry(item, draft);
        entries.Add(item.Id, entry);
        response.Headers.ETag = entry.Tag;
        return Results.Created($"{Path}/{item.Id}", draft);
    }

    private IResult Change(string id, DateOnly? occurrence, AppointmentDraft? draft, HttpContext context)
    {
        lock (gate)
        {
            if (!entries.TryGetValue(id, out var current)) return Results.NotFound();
            var tag = context.Request.Headers.IfMatch.ToString();
            if (tag.Length == 0) return Results.StatusCode(428);
            if (tag != current.Tag) return Results.StatusCode(412);

            var schedule = current.Item.Schedule;
            if (occurrence is { } day)
            {
                if (schedule.Pattern == RepeatPattern.None || !schedule.OccursOn(day)) return Invalid();
                var detached = draft?.Build(Guid.NewGuid().ToString("N"));
                if (draft is not null && detached?.Schedule.Pattern != RepeatPattern.None) return Invalid();
                var skipped = new HashSet<DateOnly>(schedule.Skipped ?? new HashSet<DateOnly>()) { day };
                var updated = current.Item with { Schedule = schedule with { Skipped = skipped } };
                entries[id] = new Entry(updated, current.Draft);
                return draft is null ? Results.NoContent() : Add(detached!, draft, context.Response);
            }

            if (draft is null)
            {
                entries.Remove(id);
                return Results.NoContent();
            }

            var item = draft.Build(id, schedule.Skipped);
            if (item is null) return Invalid();
            var replacement = new Entry(item, draft);
            entries[id] = replacement;
            context.Response.Headers.ETag = replacement.Tag;
            return Results.Ok(draft);
        }
    }
}
