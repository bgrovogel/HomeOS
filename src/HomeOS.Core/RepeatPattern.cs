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
