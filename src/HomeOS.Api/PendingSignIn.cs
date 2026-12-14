namespace HomeOS.Api;

/// <summary>An account-linking attempt waiting for its Home Assistant callback.</summary>
internal sealed record PendingSignIn(string ClientId, DateTimeOffset Until, long Generation, string Server, bool AddressFromSettings);
