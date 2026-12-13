namespace HomeOS.Api;

internal sealed record ChoreDraft(string? Name, string? Person, int Points, DateOnly? Start, string? Repeat)
{
    internal HouseholdChore? Build(string id, string[] owners)
    {
        string title = Name?.Trim() ?? "";
        if (!ValidDetails(title, Points)
            || Start is not { } start || Repeat is not ("once" or "daily" or "weekly") || Person is not { } person)
            return null;
        return person == "Family" || owners.Contains(person, StringComparer.Ordinal)
            ? new HouseholdChore(id, title, person, Points, start, Repeat) : null;
    }

    private static bool ValidDetails(string title, int points) =>
        title.Length is > 0 and <= 120 && !title.Any(char.IsControl) && points is >= 1 and <= 10_000;
}
