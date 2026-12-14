using System.Collections.Concurrent;
using System.Net;
using System.Text;

namespace HomeOS.Tests;

// In-process stand-in for the Home Assistant REST and OAuth token endpoints.
internal sealed class FakeHomeAssistant : HttpMessageHandler
{
    private int refreshes;

    public string StatesBody { get; set; } = HomeAssistantFixtures.States;
    public HttpStatusCode StatesStatus { get; set; } = HttpStatusCode.OK;
    public HttpStatusCode RevocationStatus { get; set; } = HttpStatusCode.OK;
    public bool Unreachable { get; set; }
    public bool RejectCodes { get; set; }
    public bool OmitRefreshToken { get; set; }
    public int ExpiresIn { get; set; } = 1800;
    public string? RawExpiresIn { get; set; }
    public Func<CancellationToken, Task>? PauseAuthorizationCode { get; set; }
    public Func<CancellationToken, Task>? PauseStates { get; set; }
    public ConcurrentQueue<string> Requests { get; } = new();
    public ConcurrentQueue<string> TokenForms { get; } = new();

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        string authorization = request.Headers.Authorization?.ToString() ?? "";
        Requests.Enqueue($"{request.Method} {request.RequestUri} {authorization}");
        if (Unreachable) throw new HttpRequestException("Synthetic network failure.");
        string path = request.RequestUri!.AbsolutePath;
        if (request.Method == HttpMethod.Post && path == "/auth/revoke")
        {
            TokenForms.Enqueue(await request.Content!.ReadAsStringAsync(cancellationToken));
            return new HttpResponseMessage(RevocationStatus);
        }
        if (request.Method == HttpMethod.Post && path == "/auth/token")
        {
            string form = await request.Content!.ReadAsStringAsync(cancellationToken);
            TokenForms.Enqueue(form);
            if (form.Contains("grant_type=authorization_code", StringComparison.Ordinal) && PauseAuthorizationCode is { } pause)
                await pause(cancellationToken);
            return Token(form);
        }
        if (request.Method != HttpMethod.Get || path != "/api/states") return new HttpResponseMessage(HttpStatusCode.NotFound);
        if (PauseStates is { } pauseStates) await pauseStates(cancellationToken);
        string[] accepted = [$"Bearer {HomeAssistantFixtures.LongLivedToken}", $"Bearer {HomeAssistantFixtures.FirstAccessToken}",
            $"Bearer {HomeAssistantFixtures.SecondAccessToken}"];
        if (!accepted.Contains(authorization)) return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        return new HttpResponseMessage(StatesStatus) { Content = new StringContent(StatesBody, Encoding.UTF8, "application/json") };
    }

    private HttpResponseMessage Token(string form)
    {
        if (form.Contains("action=revoke", StringComparison.Ordinal))
            return form.Contains($"token={HomeAssistantFixtures.RefreshToken}", StringComparison.Ordinal)
                ? new HttpResponseMessage(HttpStatusCode.OK) : new HttpResponseMessage(HttpStatusCode.BadRequest);
        bool code = form.Contains("grant_type=authorization_code", StringComparison.Ordinal)
            && form.Contains($"code={HomeAssistantFixtures.AuthorizationCode}", StringComparison.Ordinal) && !RejectCodes;
        bool refresh = form.Contains("grant_type=refresh_token", StringComparison.Ordinal)
            && form.Contains($"refresh_token={HomeAssistantFixtures.RefreshToken}", StringComparison.Ordinal);
        if (!code && !refresh) return new HttpResponseMessage(HttpStatusCode.BadRequest);
        string access = refresh && Interlocked.Increment(ref refreshes) > 0 ? HomeAssistantFixtures.SecondAccessToken : HomeAssistantFixtures.FirstAccessToken;
        string refreshField = code && !OmitRefreshToken ? $",\"refresh_token\":\"{HomeAssistantFixtures.RefreshToken}\"" : "";
        string body = $"{{\"access_token\":\"{access}\",\"token_type\":\"Bearer\",\"expires_in\":{RawExpiresIn ?? ExpiresIn.ToString(System.Globalization.CultureInfo.InvariantCulture)}{refreshField}}}";
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }
}
