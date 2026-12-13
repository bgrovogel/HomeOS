namespace HomeOS.Api;

internal sealed record LinkRequest(string Provider, string Owner, string Url)
{
    public Uri? Address()
    {
        if (string.IsNullOrWhiteSpace(Url) || Url.Length > 4096 || string.IsNullOrWhiteSpace(Owner)
            || Owner.Length > 80 || Owner.Trim() != Owner || Owner == "Everyone" || Owner.Any(char.IsControl)) return null;
        string value = Url.Trim();
        if (Provider == "Apple" && value.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase))
            value = "https://" + value[9..];
        if (!Uri.TryCreate(value, UriKind.Absolute, out Uri? uri) || uri.Scheme != "https"
            || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || uri.AbsolutePath == "/") return null;
        string host = uri.IdnHost;
        bool allowed = Provider switch
        {
            "Google" => host == "calendar.google.com" && uri.AbsolutePath.StartsWith("/calendar/ical/", StringComparison.Ordinal),
            "Apple" => host == "icloud.com" || host.EndsWith(".icloud.com", StringComparison.Ordinal),
            "Outlook" => host is "outlook.office365.com" or "outlook.office.com" or "outlook.live.com",
            _ => false
        };
        return allowed ? uri : null;
    }
}
