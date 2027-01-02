using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record AppointmentDraft(string Name, string Person, DateOnly Day, TimeOnly? Time,
    TimeOnly? End, string Repeat, DateOnly? Until, string? Location, string? Notes, string? Category = null)
{
    internal Appointment? Build(string id, IReadOnlySet<DateOnly>? skipped = null)
    {
        if (InvalidTitleOrCategory() || string.IsNullOrWhiteSpace(Person)
            || Day.Year is 1 or 9999 || Until < Day || End.HasValue && (!Time.HasValue || End <= Time)
            || Location?.Length > 250 || Notes?.Length > 4000 || Time?.Ticks % TimeSpan.TicksPerMinute > 0
            || End?.Ticks % TimeSpan.TicksPerMinute > 0
            || !Enum.TryParse<RepeatPattern>(Repeat, out RepeatPattern pattern) || pattern.ToString() != Repeat
            || !Enum.IsDefined(pattern) || pattern == RepeatPattern.None && Until.HasValue)
        {
            return null;
        }

        var schedule = new Recurrence(Day, pattern, Until);
        if (!schedule.OccursOn(Day)) return null;
        return new Appointment(id, Name, Person, Time, schedule with { Skipped = skipped })
        {
            Category = NormalizedCategory(),
        };
    }

    private bool InvalidTitleOrCategory() =>
        string.IsNullOrWhiteSpace(Name) || Name.Length > 200 || !ValidCategory(Category);

    private string? NormalizedCategory() => string.IsNullOrWhiteSpace(Category) ? null : Category.Trim();

    private static bool ValidCategory(string? value) =>
        value is null || value.Length <= 60 && !value.Any(char.IsControl);
}
