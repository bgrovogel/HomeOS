using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using System.Net;
using System.Net.Http.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CameraPilotAccessTests
{
    private const string Origin = "http://127.0.0.1:5488";
    private const string Code = "9ba654f321c00f5ff78f2bc4d16a3ebc2cb329d61ece11ae";
    private static readonly Uri Session = new("/api/v1/camera-pilot/session", UriKind.Relative);

    [Test]
    public async Task TrustedDisplaySurvivesRestartButRevokedCredentialsStayDenied()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-display-");
        try
        {
            string database = Path.Combine(folder.CreateSubdirectory("data").FullName, "local.db");
            string household = Guid.NewGuid().ToString();
            string ring = Path.Combine(folder.FullName, "keys");
            var clock = new FakeTimeProvider();
            string proof = new('a', 48);
            string cookie;
            await using (var initial = new IsolatedHost("Local", database, household, keyRing: ring))
            {
                await using WebApplicationFactory<Program> app = DisplayHost(initial, clock, allowPairing: true);
                using HttpClient browser = DisplayBrowser(app);
                using HttpResponseMessage paired = await browser.PostAsJsonAsync(Session, new { code = Code, proof, trusted = true });
                Assert.That(paired.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The operator can approve the display.");
                cookie = paired.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
                Assert.That(paired.Headers.GetValues("Set-Cookie").Single(), Does.Contain("max-age=31536000").And.Contain("httponly").And.Contain("samesite=strict"),
                    "A trusted browser needs a durable cookie.");
            }

            // Act
            clock.Advance(TimeSpan.FromDays(15));
            await using (var other = new IsolatedHost("Local", database, Guid.NewGuid().ToString(), keyRing: ring))
            {
                await using WebApplicationFactory<Program> app = DisplayHost(other, clock);
                using HttpClient browser = DisplayBrowser(app, cookie, proof);
                using HttpResponseMessage denied = await browser.GetAsync(Session);
                Assert.That(denied.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Trust belongs to one household.");
            }
            await using (var restarted = new IsolatedHost("Local", database, household, keyRing: ring))
            {
                await using WebApplicationFactory<Program> app = DisplayHost(restarted, clock);
                using HttpClient browser = DisplayBrowser(app, cookie, proof);
                using HttpClient wrong = DisplayBrowser(app, cookie, new string('b', 48));
                using HttpResponseMessage refused = await wrong.DeleteAsync(Session);
                using HttpResponseMessage ready = await browser.GetAsync(Session);
                using HttpResponseMessage catalog = await browser.GetAsync(new Uri("/api/v1/camera-pilot/cameras", UriKind.Relative));
                using HttpResponseMessage revoked = await browser.DeleteAsync(Session);
                using HttpResponseMessage rejected = await browser.GetAsync(new Uri("/api/v1/camera-pilot/cameras", UriKind.Relative));
                using (Assert.EnterMultipleScope())
                {
                    Assert.That(ready.Headers.GetValues("X-HomeOS-Camera-Access").Single(), Is.EqualTo("trusted"), "Settings distinguishes the grant.");
                    Assert.That(catalog.Headers.Contains("Set-Cookie"), Is.True, "Opening the wall renews the cookie.");
                    Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Cookie alone cannot remove a display.");
                    Assert.That(ready.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Trusted cameras outlive the original host.");
                    Assert.That(revoked.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Settings revokes this display.");
                    Assert.That(rejected.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "The catalog immediately denies old credentials.");
                }
            }

            // Assert
            await using var final = new IsolatedHost("Local", database, household, keyRing: ring);
            await using WebApplicationFactory<Program> restored = DisplayHost(final, clock);
            using HttpClient replay = DisplayBrowser(restored, cookie, proof);
            using HttpResponseMessage deniedAfterRestart = await replay.GetAsync(Session);
            Assert.That(deniedAfterRestart.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Revocation survives restart.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    private static WebApplicationFactory<Program> DisplayHost(IsolatedHost root, TimeProvider clock, bool allowPairing = false) =>
        root.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("HomeOS:CameraPilot:Enabled", "true");
            if (allowPairing) builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
            builder.ConfigureServices(services => services.AddSingleton(clock));
        });

    private static HttpClient DisplayBrowser(WebApplicationFactory<Program> app, string? cookie = null, string? proof = null)
    {
        HttpClient browser = app.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri(Origin),
            HandleCookies = false
        });
        browser.DefaultRequestHeaders.Add("Origin", Origin);
        browser.DefaultRequestHeaders.Add("Sec-Fetch-Site", "same-origin");
        if (cookie is not null) browser.DefaultRequestHeaders.Add("Cookie", cookie);
        if (proof is not null) browser.DefaultRequestHeaders.Add("X-HomeOS-Camera-Proof", proof);
        return browser;
    }

    [Test]
    public async Task CameraPairingIsUnavailableOutsideLocalEvenWithACode()
    {
        // Arrange
        await using var root = new IsolatedHost();
        await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code));
        using HttpClient browser = app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri(Origin) });

        // Act
        using HttpResponseMessage result = await browser.GetAsync(Session);

        // Assert
        Assert.That(result.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "A configured code cannot enable camera pairing outside the Local profile.");
    }

    [TestCase(false, false)]
    [TestCase(true, false)]
    [TestCase(false, true)]
    public async Task OnlyOnePairingWorksBeforeExpiry(bool codeExpired, bool sessionExpired)
    {
        // Arrange
        var clock = new FakeTimeProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-camera-pairing-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:AllowedOrigins:0", "http://127.0.0.1:5489");
                builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(clock));
            });
            using HttpClient browser = app.CreateClient(new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri(Origin),
                HandleCookies = true
            });
            browser.DefaultRequestHeaders.Add("Origin", Origin);
            browser.DefaultRequestHeaders.Add("Sec-Fetch-Site", "same-origin");
            if (codeExpired)
            {
                using HttpResponseMessage initial = await browser.GetAsync(Session);
                clock.Advance(TimeSpan.FromMinutes(6));
            }

            // Act
            using var otherSite = new HttpRequestMessage(HttpMethod.Post, Session)
            {
                Content = JsonContent.Create(new { code = Code })
            };
            otherSite.Headers.Add("Origin", "http://127.0.0.1:5489");
            otherSite.Headers.Add("Sec-Fetch-Site", "same-site");
            using HttpResponseMessage blocked = await browser.SendAsync(otherSite);
            using HttpResponseMessage mistyped = await browser.PostAsJsonAsync(Session, new { code = new string('0', 48) });
            using HttpResponseMessage missingProof = await browser.PostAsJsonAsync(Session, new { code = Code });
            using HttpResponseMessage invalidProof = await browser.PostAsJsonAsync(Session, new { code = Code, proof = "invalid" });
            string proof = new('a', 48);
            using HttpResponseMessage pair = await browser.PostAsJsonAsync(Session, new { code = Code, proof });
            var camera = new Uri("/api/v1/camera-pilot/camera", UriKind.Relative);
            using HttpResponseMessage withoutProof = await browser.GetAsync(camera);
            using var withProof = new HttpRequestMessage(HttpMethod.Get, camera);
            withProof.Headers.Add("X-HomeOS-Camera-Proof", proof);
            using HttpResponseMessage withProofResult = await browser.SendAsync(withProof);
            using HttpResponseMessage replay = await browser.PostAsJsonAsync(Session, new { code = Code, proof });
            browser.DefaultRequestHeaders.Add("X-HomeOS-Camera-Proof", proof);
            using HttpResponseMessage active = await browser.GetAsync(Session);
            string? cookie = pair.Headers.TryGetValues("Set-Cookie", out IEnumerable<string>? cookies)
                ? cookies.Single().Split(';')[0]
                : null;
            using var otherPort = new HttpRequestMessage(HttpMethod.Get, new Uri("http://127.0.0.1:5489" + Session));
            if (cookie is not null) otherPort.Headers.Add("Cookie", cookie.Replace("homeos_camera_5488=", "homeos_camera_5489=", StringComparison.Ordinal));
            using HttpResponseMessage crossPort = await browser.SendAsync(otherPort);
            if (sessionExpired) clock.Advance(TimeSpan.FromHours(1));
            using HttpResponseMessage revoked = await browser.DeleteAsync(Session);
            using var afterRequest = new HttpRequestMessage(HttpMethod.Get, Session);
            if (cookie is not null) afterRequest.Headers.Add("Cookie", cookie);
            using HttpResponseMessage after = await browser.SendAsync(afterRequest);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(mistyped.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "A different code is rejected.");
                Assert.That(blocked.StatusCode, Is.EqualTo(HttpStatusCode.NotFound),
                    "A generally allowed origin must still be denied by the camera-specific boundary.");
                Assert.That(crossPort.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized),
                    "The camera session must not authorize requests against a different origin, even with the cookie.");
                Assert.That(missingProof.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Pairing requires a proof.");
                Assert.That(invalidProof.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Malformed proof cannot consume the code.");
                Assert.That(pair.StatusCode, Is.EqualTo(codeExpired ? HttpStatusCode.Unauthorized : HttpStatusCode.NoContent),
                    "Only a valid unexpired code can pair the browser.");
                Assert.That(replay.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "A code can be redeemed once.");
                Assert.That(withoutProof.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized),
                    "The cookie alone must never authorize the camera route.");
                Assert.That(withProofResult.StatusCode, Is.EqualTo(codeExpired ? HttpStatusCode.Unauthorized : HttpStatusCode.NotFound),
                    "The matching proof allows access to the configured camera lookup, which is empty in this fixture.");
                Assert.That(active.StatusCode, Is.EqualTo(codeExpired ? HttpStatusCode.Unauthorized : HttpStatusCode.NoContent),
                    "Only the browser with the new cookie can read the session.");
                Assert.That(revoked.StatusCode, Is.EqualTo(codeExpired || sessionExpired ? HttpStatusCode.Unauthorized : HttpStatusCode.NoContent),
                    "A paired browser can revoke an active session, and expired sessions are already denied.");
                Assert.That(after.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "Revoking a session ends access.");
                if (!codeExpired)
                {
                    Assert.That(pair.Headers.GetValues("Set-Cookie").Single(), Does.Contain("httponly").And.Contain("samesite=strict"),
                        "The cookie should stay outside JavaScript and cross-site requests.");
                }
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }
}
