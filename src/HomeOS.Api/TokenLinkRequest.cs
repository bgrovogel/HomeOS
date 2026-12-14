namespace HomeOS.Api;

/// <summary>A manual link with a trusted Home Assistant address and a long-lived access token.</summary>
/// <param name="Url">The Home Assistant address; only its origin is kept.</param>
/// <param name="Token">The long-lived access token, protected before it is saved.</param>
/// <param name="ConfirmUnencryptedHttp">Explicit consent to send the token over HTTP to another computer.</param>
internal sealed record TokenLinkRequest(string? Url, string? Token, bool ConfirmUnencryptedHttp = false)
{
    private const int MaximumUrl = 2048;
    private const int MaximumToken = 8192;

    /// <summary>The origin to save, or null when the address or token is not acceptable.</summary>
    internal string? Address()
    {
        if (string.IsNullOrWhiteSpace(Token) || Token.Length > MaximumToken || Token.Any(char.IsControl)) return null;
        return Origin(Url);
    }

    /// <summary>Reports whether the validated origin needs explicit HTTP consent.</summary>
    internal bool RequiresConfirmation(string origin)
    {
        var address = new Uri(origin);
        return !ConfirmUnencryptedHttp && address.Scheme == Uri.UriSchemeHttp && !HomeAssistantTarget.IsLoopback(address);
    }

    internal static string? Origin(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > MaximumUrl) return null;
        if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out Uri? address)) return null;
        if (address.Scheme is not ("http" or "https") || address.UserInfo.Length != 0 || HomeAssistantTarget.Refuses(address.Host)) return null;
        return address.GetLeftPart(UriPartial.Authority);
    }
}
