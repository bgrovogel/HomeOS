namespace HomeOS.Api;

internal sealed record RewardDraft(string? Name, int Points)
{
    internal RewardOffer? Build(string id)
    {
        string title = Name?.Trim() ?? "";
        return title.Length is > 0 and <= 120 && !title.Any(char.IsControl) && Points is >= 1 and <= 10_000
            ? new(id, title, Points) : null;
    }
}
