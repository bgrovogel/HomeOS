namespace HomeOS.Core;

/// <summary>A household appointment with a recurrence schedule.</summary>
/// <param name="Id">Stable appointment identifier.</param>
/// <param name="Name">Title shown in the calendar.</param>
/// <param name="Person">Household owner or Family.</param>
/// <param name="Time">Local time, or null for an all-day appointment.</param>
/// <param name="Schedule">Dates on which the appointment occurs.</param>
public sealed record Appointment(string Id, string Name, string Person, TimeOnly? Time, Recurrence Schedule)
{
    /// <summary>Optional category for all occurrences of this local appointment.</summary>
    public string? Category { get; init; }
}
