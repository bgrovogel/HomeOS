namespace HomeOS.Api;

/// <summary>A saved Home Assistant link: the server origin, a protected secret and, for account links, the OAuth client.</summary>
internal sealed record HomeAssistantLink(string Url, string Secret, string? ClientId, bool AddressFromSettings = false);
