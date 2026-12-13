namespace HomeOS.Api;

internal sealed record LegacyEvent(string Name, string Day, string? Person, string? Time,
    string? End, string? Repeat, string? Until, string? Location, string? Notes, string[]? Skip);
