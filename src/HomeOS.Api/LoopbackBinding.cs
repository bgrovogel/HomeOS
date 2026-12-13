namespace HomeOS.Api;

/// <summary>Refuses to start a household profile that is configured to be reachable from another computer.</summary>
internal static class LoopbackBinding
{
    /// <summary>Throws when the listening addresses or allowed host names reach beyond the loopback interface.</summary>
    public static void Require(IConfiguration config)
    {
        if (Violation(config) is { } setting)
        {
            throw new InvalidOperationException(
                $"HomeOS household profiles accept loopback addresses only, so {setting} must not expose the API beyond this computer.");
        }
    }

    /// <summary>Throws when a listening address the server actually bound reaches beyond the loopback interface.</summary>
    public static void RequireBound(IEnumerable<string> addresses)
    {
        string? exposed = addresses.FirstOrDefault(address => !IsLoopbackUrl(address));
        if (exposed is not null)
        {
            throw new InvalidOperationException(
                $"HomeOS household profiles accept loopback addresses only, so the bound address {exposed} must not expose the API beyond this computer.");
        }
    }

    private static string? Violation(IConfiguration config)
    {
        // The port settings bind every network interface, so they cannot be made loopback-only.
        if (!string.IsNullOrWhiteSpace(config["HTTP_PORTS"])) return "HTTP_PORTS";
        if (!string.IsNullOrWhiteSpace(config["HTTPS_PORTS"])) return "HTTPS_PORTS";
        if (!Split(config["urls"]).All(IsLoopbackUrl)) return "urls";
        IEnumerable<string> endpoints = config.GetSection("Kestrel:Endpoints").GetChildren()
            .Select(endpoint => endpoint["Url"]).OfType<string>();
        if (!endpoints.All(IsLoopbackUrl)) return "Kestrel:Endpoints";
        string[] hosts = Split(config["AllowedHosts"]);
        return hosts.Length == 0 || !hosts.All(IsLoopbackName) ? "AllowedHosts" : null;
    }

    private static string[] Split(string? list) =>
        (list ?? string.Empty).Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static bool IsLoopbackUrl(string url)
    {
        int separator = url.IndexOf("://", StringComparison.Ordinal);
        if (separator <= 0) return false;
        string authority = url[(separator + 3)..].Split('/')[0];
        return IsLoopbackName(authority);
    }

    private static bool IsLoopbackName(string entry) => LoopbackHost.IsLoopback(HostString.FromUriComponent(entry).Host);
}
