namespace HomeOS.Api;

internal sealed record ChoreCompletion(string? Job, DateOnly Day, string? Person, int Points);
