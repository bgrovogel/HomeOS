namespace HomeOS.Core;

/// <summary>Inclusive local calendar days for previewing the household import horizon.</summary>
public sealed record CalendarWindow(DateOnly Start, DateOnly End)
{
    public static CalendarWindow? Around(DateOnly day)
    {
        if (day.DayNumber < 7 || day.DayNumber > DateOnly.MaxValue.DayNumber - 92)
        {
            return null;
        }

        return new(day.AddDays(-7), day.AddDays(92));
    }
}
