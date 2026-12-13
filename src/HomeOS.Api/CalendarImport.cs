using HomeOS.Core;
using Ical.Net.CalendarComponents;
using Ical.Net.DataTypes;
using Ical.Net.Evaluation;
using System.Globalization;

namespace HomeOS.Api;

internal static class CalendarImport
{
    public static IReadOnlyList<ImportedEvent> Parse(string text, string owner, DateOnly today, TimeZoneInfo zone)
    {
        if (text.Length > 2_000_000 || !text.Trim().StartsWith("BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase)
            || !text.Trim().EndsWith("END:VCALENDAR", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Expected one complete calendar.");

        CalendarWindow window = CalendarWindow.Around(today) ?? throw new ArgumentOutOfRangeException(nameof(today));
        Ical.Net.Calendar calendar = Ical.Net.Calendar.Load(text) ?? throw new InvalidDataException("Missing calendar.");
        var first = new CalDateTime(window.Start.AddDays(-1).ToDateTime(TimeOnly.MinValue));
        var options = new EvaluationOptions { MaxUnmatchedIncrementsLimit = 50000 };
        var events = new List<ImportedEvent>();
        int remaining = 50000;
        foreach (Occurrence occurrence in calendar.GetOccurrences<CalendarEvent>(first, options))
        {
            if (--remaining < 0) throw new InvalidDataException("Calendar expansion exceeded its limit.");
            CalDateTime start = occurrence.Period.StartTime;
            DateTime local = start.IsFloating || !start.HasTime ? start.Value :
                TimeZoneInfo.ConvertTimeFromUtc(start.AsUtc, zone);
            var day = DateOnly.FromDateTime(local);
            if (day.DayNumber > window.End.DayNumber + 2) break;
            if (day < window.Start || day > window.End || occurrence.Source is not CalendarEvent item
                || string.Equals(item.Status, "CANCELLED", StringComparison.OrdinalIgnoreCase)) continue;
            if (string.IsNullOrWhiteSpace(item.Uid)) throw new InvalidDataException("Calendar entry lacks UID.");
            string stamp = start.Value.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture);
            string id = item.RecurrenceRule is null && item.RecurrenceIdentifier is null && !item.Properties.ContainsKey("RDATE") ? item.Uid : $"{item.Uid}-{stamp}";
            string title = string.IsNullOrWhiteSpace(item.Summary) ? "Busy" : item.Summary;
            events.Add(new ImportedEvent(id, title, owner, start.HasTime ? new TimeOnly(local.Hour, local.Minute) : null, day));
        }
        return events;
    }
}

internal sealed record FeedSnapshot(bool Stale, IReadOnlyList<ImportedEvent> Events);

internal sealed class FeedCache
{
    private volatile FeedSnapshot current = new(true, []);
    public FeedSnapshot Current => current;
    public void MarkStale() => current = current with { Stale = true };
    public void Refresh(string text, string owner, DateOnly today, TimeZoneInfo zone)
    {
        try
        {
            current = new(false, CalendarImport.Parse(text, owner, today, zone));
        }
        catch (Exception error) when (error is not OutOfMemoryException)
        {
            MarkStale();
        }
    }
}
