namespace HomeOS.Api;

/// <summary>A browser asking to pair with a one-time code and the name to list it under.</summary>
internal sealed record PairingRequest(string? Code, string? Name);
