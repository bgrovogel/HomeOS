namespace HomeOS.Core;

public sealed record Appointment(string Id, string Name, string Person, TimeOnly? Time, Recurrence Schedule);
public sealed record ImportedEvent(string Id, string Name, string Person, TimeOnly? Time, DateOnly Day);
public sealed record AgendaItem(string Id, string Name, string Person, TimeOnly? Time, DateOnly Occurrence, bool ReadOnly);

public static class DailyAgenda
{
    public static IReadOnlyList<AgendaItem> ForDay(DateOnly day, string owner,
        IEnumerable<Appointment> appointments, IEnumerable<ImportedEvent> imports)
    {
        // Input must already be authorized. This is the legacy display filter only.
        bool Visible(string person) => owner == "Everyone" || person == "Family" || person == owner;

        var local = appointments
            .Where(item => Visible(item.Person) && item.Schedule.OccursOn(day))
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, false));
        var external = imports
            .Where(item => item.Day == day && Visible(item.Person))
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, true));

        return local.Concat(external)
            .OrderBy(item => item.Time)
            .ThenBy(item => item.Name, StringComparer.CurrentCulture)
            .ToArray();
    }
}
