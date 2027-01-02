namespace HomeOS.Core;

/// <summary>Combines household appointments and imported events into an agenda.</summary>
public static class DailyAgenda
{
    /// <summary>Returns matching occurrences for one local date in display order.</summary>
    public static IReadOnlyList<AgendaItem> ForDay(DateOnly day, string owner,
        IEnumerable<Appointment> appointments, IEnumerable<ImportedEvent> imports)
    {
        // Input must already be authorized. This is the legacy display filter only.
        bool Visible(string person) => owner == "Everyone" || person == "Family" || person == owner;

        IEnumerable<AgendaItem> local = appointments
            .Where(item => Visible(item.Person) && item.Schedule.OccursOn(day))
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, false)
            {
                Categories = item.Category is null ? [] : [item.Category],
            });
        IEnumerable<AgendaItem> external = imports
            .Where(item => item.Day == day && Visible(item.Person))
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, true)
            {
                CalendarId = item.CalendarId,
                Categories = item.Categories,
            });

        return local.Concat(external)
            .OrderBy(item => item.Time)
            .ThenBy(item => item.Name, StringComparer.CurrentCulture)
            .ToArray();
    }
}
