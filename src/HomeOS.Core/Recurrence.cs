namespace HomeOS.Core;

public enum RepeatPattern
{
    None,
    Daily,
    Weekdays,
    Weekly,
    Monthly
}

public sealed record Recurrence(DateOnly Start, RepeatPattern Pattern, DateOnly? Until = null,
    IReadOnlySet<DateOnly>? Skipped = null)
{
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
