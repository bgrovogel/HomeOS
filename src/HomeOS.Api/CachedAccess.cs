namespace HomeOS.Api;

/// <summary>A short-lived Home Assistant access token kept in memory for one protected refresh token.</summary>
internal sealed record CachedAccess(string Secret, string Token, DateTimeOffset Until);
