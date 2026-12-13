using System.Globalization;
using System.Text.Json;
using HomeOS.Core;

namespace HomeOS.Api;

internal static class LegacyCalendar
{
    private sealed record LegacyEvent(string Name, string Day, string? Person, string? Time,
        string? End, string? Repeat, string? Until, string? Location, string? Notes, string[]? Skip);

    private static DateOnly Date(string text) =>
        DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly day)
            ? day : throw new InvalidDataException("Invalid appointment date.");

    private static TimeOnly? Time(string? text)
    {
        if (string.IsNullOrEmpty(text)) return null;
        return TimeOnly.TryParseExact(text, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out TimeOnly time)
            ? time : throw new InvalidDataException("Invalid appointment time.");
    }

    public static void ConvertEvents(CalendarDatabase db, string events)
    {
        string[] owners = db.Owners();
        LegacyEvent[] rows = JsonSerializer.Deserialize<LegacyEvent[]>(events, JsonSerializerOptions.Web)
            ?? throw new InvalidDataException("Expected events.");
        foreach (LegacyEvent row in rows)
        {
            string owner = string.IsNullOrEmpty(row.Person) ? "Family" : row.Person;
            if (owner != "Family" && !owners.Contains(owner, StringComparer.Ordinal))
                throw new InvalidDataException("Unknown calendar owner.");
            string frequency = string.IsNullOrEmpty(row.Repeat) ? "none" : row.Repeat;
            if (!Enum.TryParse<RepeatPattern>(frequency, true, out RepeatPattern repeat)
                || !string.Equals(repeat.ToString(), frequency, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Invalid repeat pattern.");

            var draft = new AppointmentDraft(row.Name, owner, Date(row.Day), Time(row.Time), Time(row.End),
                repeat.ToString(), string.IsNullOrEmpty(row.Until) ? null : Date(row.Until), row.Location, row.Notes);
            Appointment item = draft.Build(Guid.NewGuid().ToString("N"), row.Skip?.Select(Date).ToHashSet())
                ?? throw new InvalidDataException("Invalid appointment.");
            db.Insert(item, draft);
        }
        db.SaveChanges();
        db.ChangeTracker.Clear();
        if (db.Snapshot().Length != rows.Length)
            throw new InvalidDataException("Event count mismatch.");
    }
}
