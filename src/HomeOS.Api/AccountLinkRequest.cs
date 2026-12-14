namespace HomeOS.Api;

/// <summary>Starts an account sign-in using the Home Assistant address entered in Settings.</summary>
/// <param name="Url">The Home Assistant address, reduced to its origin before use.</param>
internal sealed record AccountLinkRequest(string? Url)
{
    internal string? Address()
    {
        if (TokenLinkRequest.Origin(Url) is not { } origin) return null;
        var address = new Uri(origin);
        return address.Scheme == Uri.UriSchemeHttps || HomeAssistantTarget.IsLoopback(address) ? origin : null;
    }
}
