namespace HomeOS.Core;

/// <summary>Supported recurrence intervals for a household appointment.</summary>
public enum RepeatPattern
{
    /// <summary>Occurs once on the start date.</summary>
    None,
    /// <summary>Occurs every calendar day.</summary>
    Daily,
    /// <summary>Occurs Monday through Friday.</summary>
    Weekdays,
    /// <summary>Occurs on the same day of the week as the start date.</summary>
    Weekly,
    /// <summary>Occurs on the same numbered day of the month when that day exists.</summary>
    Monthly
}

/// <summary>Defines a series in local calendar dates.</summary>
/// <param name="Start">First possible occurrence.</param>
/// <param name="Pattern">Interval between occurrences.</param>
/// <param name="Until">Last allowed date, or null for an open-ended series.</param>
/// <param name="Skipped">Individual dates excluded from the series.</param>
public sealed record Recurrence(DateOnly Start, RepeatPattern Pattern, DateOnly? Until = null,
    IReadOnlySet<DateOnly>? Skipped = null)
{
    /// <summary>Returns whether the series includes the specified local date.</summary>
    public bool OccursOn(DateOnly day)
    {
        if (Pattern == RepeatPattern.None)
        {
            return day == Start;
        }

        if (day < Start || day > Until || Skipped?.Contains(day) == true)
        {
            return false;
        }

        return Pattern switch
        {
            RepeatPattern.Daily => true,
            RepeatPattern.Weekdays => day.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday),
            RepeatPattern.Weekly => day.DayOfWeek == Start.DayOfWeek,
            RepeatPattern.Monthly => day.Day == Start.Day,
            _ => day == Start
        };
    }
}
