using Microsoft.AspNetCore.Http;
using System.Net.Http.Json;
using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Home Assistant OAuth account linking and bearer selection, ported from the legacy ha-auth module.</summary>
internal sealed partial class HomeAssistantAccount : IDisposable
{
    internal const string CallbackPath = "api/v1/devices/account/callback";
    private const int MaximumPending = 16;
    private static readonly TimeSpan PendingLifetime = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan RefreshMargin = TimeSpan.FromSeconds(60);
    private const double MaximumLifetimeSeconds = 86_400;
    private readonly Dictionary<string, PendingSignIn> pending = new(StringComparer.Ordinal);
    private readonly Lock sync = new();
    private readonly HttpClient client;
    private readonly TimeProvider clock;
    private readonly HomeAssistantLinkStore store;
    private readonly ILogger<HomeAssistantAccount> logger;
    private CachedAccess? access;
    private long generation;

    public HomeAssistantAccount(HomeAssistantTransport transport, IConfiguration configuration, HostingProfile profile,
        TimeProvider clock, HomeAssistantLinkStore store, ILogger<HomeAssistantAccount> logger)
    {
        Server = ServerOrigin(configuration["HomeOS:HomeAssistant:Url"] ?? (profile.Samples ? SampleHomeAssistant.Origin : null));
        client = new HttpClient(transport.Handler, disposeHandler: false) { Timeout = TimeSpan.FromSeconds(12) };
        this.clock = clock;
        this.store = store;
        this.logger = logger;
    }

    /// <summary>The configured Home Assistant origin for account linking, or null when account linking is off.</summary>
    internal string? Server { get; }

    /// <summary>True while an access token is cached in memory.</summary>
    internal bool HoldsAccessToken => access is not null;

    internal static string? ServerOrigin(string? value)
    {
        if (string.IsNullOrEmpty(value)) return null;
        return TokenLinkRequest.Origin(value)
            ?? throw new InvalidOperationException("HomeOS:HomeAssistant:Url must be an absolute http or https address without credentials.");
    }

    internal string? Begin(string? origin, string server, bool fromSettings)
    {
        string? clientId = ClientId(origin);
        if (clientId is null) return null;
        string state = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        DateTimeOffset now = clock.GetUtcNow();
        lock (sync)
        {
            foreach (string expired in pending.Where(entry => entry.Value.Until <= now).Select(entry => entry.Key).ToArray())
                pending.Remove(expired);
            while (pending.Count >= MaximumPending) pending.Remove(pending.MinBy(entry => entry.Value.Until).Key);
            pending[state] = new PendingSignIn(clientId, now + PendingLifetime, generation, server, fromSettings);
        }
        QueryString query = QueryString.Create(new Dictionary<string, string?>
        {
            ["client_id"] = clientId,
            ["redirect_uri"] = clientId + CallbackPath,
            ["state"] = state,
            ["response_type"] = "code"
        });
        return server + "/auth/authorize" + query.ToUriComponent();
    }

    internal async Task<(HomeAssistantLink Link, long Generation)?> FinishAsync(string? code, string? state, CancellationToken token)
    {
        PendingSignIn? session = Take(state);
        if (session is null || session.Until <= clock.GetUtcNow() || string.IsNullOrEmpty(code)) return null;
        TokenGrant grant = await ExchangeAsync(session.Server, new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["client_id"] = session.ClientId
        }, token);
        if (string.IsNullOrEmpty(grant.RefreshToken)) return null;
        string protectedToken = session.AddressFromSettings
            ? store.ProtectAccount(session.Server, session.ClientId, grant.RefreshToken)
            : store.Protect(grant.RefreshToken);
        var link = new HomeAssistantLink(session.Server, protectedToken, session.ClientId, session.AddressFromSettings);
        lock (sync)
        {
            if (session.Generation != generation) return null;
            Remember(link, grant);
            return (link, session.Generation);
        }
    }

    internal async Task<string> BearerAsync(HomeAssistantLink link, CancellationToken token)
    {
        if (link.ClientId is null) return store.Unprotect(link.Secret);
        if (!TargetsLinkedServer(link))
            throw new InvalidOperationException("The configured Home Assistant server changed. Link the account again.");
        CachedAccess? cached = access;
        if (cached is not null && cached.Link == link && cached.Until > clock.GetUtcNow()) return cached.Token;
        TokenGrant grant = await ExchangeAsync(link.Url, new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = link.ClientId,
            ["refresh_token"] = store.UnprotectAccount(link)
        }, token);
        return Remember(link, grant);
    }

    internal bool IsCurrent(long attempt)
    {
        lock (sync) return attempt == generation;
    }

    /// <summary>Clears cached access and invalidates sign-ins started before disconnect.</summary>
    internal void Forget()
    {
        lock (sync)
        {
            access = null;
            pending.Clear();
            generation++;
        }
    }

    /// <summary>Asks the configured server to revoke an account link's refresh token; failures never block removal.</summary>
    internal async Task RevokeAsync(HomeAssistantLink link, CancellationToken token)
    {
        if (link.ClientId is null || !TargetsLinkedServer(link)) return;
        try
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
            deadline.CancelAfter(client.Timeout);
            string refreshToken = store.UnprotectAccount(link);
            using var content = new FormUrlEncodedContent([new("token", refreshToken)]);
            using HttpResponseMessage response = await client.PostAsync(new Uri(link.Url + "/auth/revoke"), content, deadline.Token);
            if (response.StatusCode is System.Net.HttpStatusCode.NotFound or System.Net.HttpStatusCode.MethodNotAllowed)
            {
                // Older servers only offer the revocation action on the token endpoint.
                using var legacyContent = new FormUrlEncodedContent([new("token", refreshToken), new("action", "revoke")]);
                using HttpResponseMessage legacy = await client.PostAsync(new Uri(link.Url + "/auth/token"), legacyContent, deadline.Token);
                legacy.EnsureSuccessStatusCode();
                return;
            }
            response.EnsureSuccessStatusCode();
        }
        catch (Exception error) when (!token.IsCancellationRequested && error is HttpRequestException or TaskCanceledException or CryptographicException)
        {
            int status = error is HttpRequestException { StatusCode: { } code } ? (int)code : 0;
            LogRevocationFailed(logger, status);
        }
    }

    [LoggerMessage(EventId = 3004, Level = LogLevel.Warning,
        Message = "Home Assistant token revocation did not complete (status {StatusCode}). The local link was removed.")]
    private static partial void LogRevocationFailed(ILogger logger, int statusCode);

    public void Dispose() => client.Dispose();

    private static string? ClientId(string? origin)
    {
        if (!Uri.TryCreate(origin, UriKind.Absolute, out Uri? address)) return null;
        bool loopback = address.Host is "127.0.0.1" or "localhost";
        if (address.Scheme != Uri.UriSchemeHttp || !loopback || address.UserInfo.Length != 0 || address.PathAndQuery != "/") return null;
        return address.GetLeftPart(UriPartial.Authority) + "/";
    }

    private PendingSignIn? Take(string? state)
    {
        if (state is null) return null;
        lock (sync) return pending.Remove(state, out PendingSignIn? session) ? session : null;
    }

    private string Remember(HomeAssistantLink link, TokenGrant grant)
    {
        string bearer = grant.AccessToken!;
        access = new CachedAccess(link, bearer, clock.GetUtcNow() + TimeSpan.FromSeconds(grant.ExpiresIn) - RefreshMargin);
        return bearer;
    }

    private bool TargetsLinkedServer(HomeAssistantLink link) =>
        link.AddressFromSettings || string.Equals(link.Url, Server, StringComparison.Ordinal);

    private async Task<TokenGrant> ExchangeAsync(string server, Dictionary<string, string> fields, CancellationToken token)
    {
        using var content = new FormUrlEncodedContent(fields);
        using HttpResponseMessage response = await client.PostAsync(new Uri(server + "/auth/token"), content, token);
        if (!response.IsSuccessStatusCode) throw new HttpRequestException("Home Assistant refused the token request.", null, response.StatusCode);
        TokenGrant? grant = await response.Content.ReadFromJsonAsync<TokenGrant>(token);
        if (string.IsNullOrEmpty(grant?.AccessToken)) throw new InvalidDataException("Home Assistant returned no access token.");
        if (grant.ExpiresIn is not (>= 0 and <= MaximumLifetimeSeconds))
            throw new InvalidDataException("Home Assistant returned an access token lifetime outside 0 to 24 hours.");
        return grant;
    }
}
