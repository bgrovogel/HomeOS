using Microsoft.Extensions.Primitives;
using Microsoft.Net.Http.Headers;

namespace HomeOS.Api;

/// <summary>Decides which sites may send state-changing requests to the API.</summary>
internal sealed class OriginPolicy
{
    private readonly Uri[] allowed;

    private OriginPolicy(Uri[] allowed) => this.allowed = allowed;

    /// <summary>Reads HomeOS:AllowedOrigins and fails closed when an entry is malformed or, for household profiles, not loopback.</summary>
    public static OriginPolicy From(IConfiguration config, bool loopbackOnly)
    {
        string[] entries = config.GetSection("HomeOS:AllowedOrigins").Get<string[]>() ?? [];
        return new(entries.Select(entry => Parse(entry, loopbackOnly)).ToArray());
    }

    /// <summary>Allows reads, same-origin writes, writes from a configured origin and writes from clients that are not browsers.</summary>
    public bool Permits(HttpRequest request)
    {
        if (HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method)
            || HttpMethods.IsOptions(request.Method) || HttpMethods.IsTrace(request.Method))
        {
            return true;
        }

        // Browsers always attach Origin to a write, so fetch metadata without it marks a forged browser request.
        if (!request.Headers.TryGetValue(HeaderNames.Origin, out StringValues header))
        {
            return !request.Headers.ContainsKey("Sec-Fetch-Site");
        }

        return header.Count == 1 && TryParseOrigin(header[0], out Uri? origin)
            && (IsSelf(origin, request) || allowed.Any(entry => SameOrigin(entry, origin)));
    }

    private static Uri Parse(string entry, bool loopbackOnly)
    {
        if (!TryParseOrigin(entry, out Uri? origin) || (loopbackOnly && !LoopbackHost.IsLoopback(origin.Host)))
        {
            throw new InvalidOperationException(
                "HomeOS:AllowedOrigins must list http or https origins such as http://localhost:4200, and household profiles accept loopback origins only.");
        }

        return origin;
    }

    private static bool TryParseOrigin(string? text, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out Uri? origin) =>
        Uri.TryCreate(text, UriKind.Absolute, out origin)
        && origin.Scheme is "http" or "https"
        && origin.UserInfo.Length == 0
        && string.Equals(origin.GetLeftPart(UriPartial.Authority), text, StringComparison.OrdinalIgnoreCase);

    private static bool IsSelf(Uri origin, HttpRequest request) =>
        Uri.TryCreate($"{request.Scheme}://{request.Host}", UriKind.Absolute, out Uri? self) && SameOrigin(origin, self);

    private static bool SameOrigin(Uri first, Uri second) =>
        Uri.Compare(first, second, UriComponents.SchemeAndServer, UriFormat.UriEscaped, StringComparison.OrdinalIgnoreCase) == 0;
}
