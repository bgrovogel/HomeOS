namespace HomeOS.Core;

/// <summary>An occurrence ready for display in the household agenda.</summary>
/// <param name="Id">Identifier from the source record.</param>
/// <param name="Name">Title shown in the agenda.</param>
/// <param name="Person">Household owner or Family.</param>
/// <param name="Time">Local time, or null for an all-day event.</param>
/// <param name="Occurrence">Local occurrence date.</param>
/// <param name="ReadOnly">Whether HomeOS can edit the source record.</param>
public sealed record AgendaItem(string Id, string Name, string Person, TimeOnly? Time, DateOnly Occurrence, bool ReadOnly)
{
    /// <summary>Subscription identifier for a linked calendar. Local and household file events have no subscription.</summary>
    public Guid? CalendarId { get; init; }

    /// <summary>Category labels from the source, empty for an uncategorized event.</summary>
    public IReadOnlyList<string> Categories { get; init; } = [];
}
