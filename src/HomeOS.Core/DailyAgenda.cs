namespace HomeOS.Core;

/// <summary>A household appointment with a recurrence schedule.</summary>
/// <param name="Id">Stable appointment identifier.</param>
/// <param name="Name">Title shown in the calendar.</param>
/// <param name="Person">Household owner or Family.</param>
/// <param name="Time">Local time, or null for an all-day appointment.</param>
/// <param name="Schedule">Dates on which the appointment occurs.</param>
public sealed record Appointment(string Id, string Name, string Person, TimeOnly? Time, Recurrence Schedule);
/// <summary>A single occurrence from an external calendar.</summary>
/// <param name="Id">Stable occurrence identifier.</param>
/// <param name="Name">Title supplied by the calendar provider.</param>
/// <param name="Person">Household owner of the imported calendar.</param>
/// <param name="Time">Local time, or null for an all-day event.</param>
/// <param name="Day">Local occurrence date.</param>
public sealed record ImportedEvent(string Id, string Name, string Person, TimeOnly? Time, DateOnly Day);
/// <summary>An occurrence ready for display in the household agenda.</summary>
/// <param name="Id">Identifier from the source record.</param>
/// <param name="Name">Title shown in the agenda.</param>
/// <param name="Person">Household owner or Family.</param>
/// <param name="Time">Local time, or null for an all-day event.</param>
/// <param name="Occurrence">Local occurrence date.</param>
/// <param name="ReadOnly">Whether HomeOS can edit the source record.</param>
public sealed record AgendaItem(string Id, string Name, string Person, TimeOnly? Time, DateOnly Occurrence, bool ReadOnly);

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
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, false));
        IEnumerable<AgendaItem> external = imports
            .Where(item => item.Day == day && Visible(item.Person))
            .Select(item => new AgendaItem(item.Id, item.Name, item.Person, item.Time, day, true));

        return local.Concat(external)
            .OrderBy(item => item.Time)
            .ThenBy(item => item.Name, StringComparer.CurrentCulture)
            .ToArray();
    }
}
