using HomeOS.Core;
using System.Globalization;

namespace HomeOS.Api;

internal static class PreviewAgenda
{
    // Isolated fixtures for the migration preview. Never read the household store.
    internal static readonly Appointment[] Seed =
    [
        new("practice", "Practice", "Alex", new TimeOnly(16, 30),
            new Recurrence(new DateOnly(2028, 2, 28), RepeatPattern.Daily, new DateOnly(2028, 3, 1),
                new HashSet<DateOnly> { new(2028, 2, 29) })),
        new("lesson", "Lesson", "Sam", new TimeOnly(9, 0),
            new Recurrence(new DateOnly(2028, 2, 29), RepeatPattern.None))
    ];

    private static readonly ImportedEvent[] External =
    [
        new("holiday", "Holiday", "Family", null, new DateOnly(2028, 2, 29))
    ];

    public static IResult Get(CalendarDatabase store, HostingProfile profile, string? day, string? days, string? owner)
    {
        owner ??= "Everyone";
        if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var first)
            || !int.TryParse(days ?? "1", NumberStyles.None, CultureInfo.InvariantCulture, out var count)
            || count is < 1 or > 42 || first.DayNumber > DateOnly.MaxValue.DayNumber - (count - 1)
            || string.IsNullOrWhiteSpace(owner) || owner.Length > 100)
        {
            return Results.Problem(statusCode: 400, title: "Choose a valid start date, 1 to 42 days and a profile name of up to 100 characters.");
        }

        var local = store.Snapshot();
        return Results.Ok(Enumerable.Range(0, count)
            .SelectMany(offset => DailyAgenda.ForDay(first.AddDays(offset), owner, local, profile.Samples ? External : [])));
    }
}
