using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record HouseholdChore(string Id, string Name, string Person, int Points, DateOnly Start, string Repeat)
{
    internal bool Due(DateOnly day)
    {
        RepeatPattern pattern = Repeat switch
        {
            "daily" => RepeatPattern.Daily,
            "weekly" => RepeatPattern.Weekly,
            _ => RepeatPattern.None,
        };
        return new Recurrence(Start, pattern).OccursOn(day);
    }
}
