namespace HomeOS.Core;

/// <summary>A single occurrence from an external calendar.</summary>
/// <param name="Id">Stable occurrence identifier.</param>
/// <param name="Name">Title supplied by the calendar provider.</param>
/// <param name="Person">Household owner of the imported calendar.</param>
/// <param name="Time">Local time, or null for an all-day event.</param>
/// <param name="Day">Local occurrence date.</param>
public sealed record ImportedEvent(string Id, string Name, string Person, TimeOnly? Time, DateOnly Day)
{
    /// <summary>Opaque subscription identity, absent for the offline household file.</summary>
    public Guid? CalendarId { get; init; }

    /// <summary>Labels attached to this occurrence by the calendar provider.</summary>
    public IReadOnlyList<string> Categories { get; init; } = [];
}
