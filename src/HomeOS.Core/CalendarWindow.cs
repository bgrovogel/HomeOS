namespace HomeOS.Core;

/// <summary>Inclusive local calendar days for previewing the household import horizon.</summary>
/// <param name="Start">First day included in the window.</param>
/// <param name="End">Last day included in the window.</param>
public sealed record CalendarWindow(DateOnly Start, DateOnly End)
{
    /// <summary>Returns the window seven days before and ninety-two days after the reference day, or null when it exceeds the calendar bounds.</summary>
    public static CalendarWindow? Around(DateOnly day)
    {
        if (day.DayNumber < 7 || day.DayNumber > DateOnly.MaxValue.DayNumber - 92)
        {
            return null;
        }

        return new(day.AddDays(-7), day.AddDays(92));
    }
}
