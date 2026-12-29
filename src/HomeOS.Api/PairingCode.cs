namespace HomeOS.Api;

/// <summary>The stored form of the one outstanding pairing code.</summary>
internal sealed record PairingCode(string Digest, DateTimeOffset Expires, long Issued, int Failures);
