namespace HomeOS.Api;

internal sealed record ProfileSummary(string Id, string Name, bool CanRemove, bool HasPhoto = false);
