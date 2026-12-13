using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Logging;
using NSubstitute;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HostOriginGuardTests
{
    private const string Profiles = "/api/v1/household/profiles";
    private const string Appointments = "/api/v1/calendar/appointments";
    private const string Feeds = "/api/v1/calendar/feeds";

    private static HttpRequestMessage Build(HttpMethod method, string route, string? host = null, string? origin = null,
        string? fetchSite = null, bool withBody = false)
    {
        var request = new HttpRequestMessage(method, new Uri(route, UriKind.Relative));
        if (host is not null) request.Headers.Host = host;
        if (origin is not null) request.Headers.TryAddWithoutValidation("Origin", origin);
        if (fetchSite is not null) request.Headers.TryAddWithoutValidation("Sec-Fetch-Site", fetchSite);
        if (withBody) request.Content = JsonContent.Create(new { name = "Visitor" });
        return request;
    }

    public static IEnumerable<TestCaseData> ForeignOriginCases()
    {
        (string Method, string Route)[] changes =
        [
            ("POST", Profiles), ("POST", Appointments), ("PUT", Appointments + "/abc"), ("PATCH", Profiles),
            ("DELETE", Appointments + "/abc"), ("POST", Feeds), ("DELETE", Feeds + "/" + Guid.Empty),
        ];
        string[] origins = ["http://attacker.example", "null", "http://localhost:9999", "https://localhost", "http://localhost.attacker.example"];
        foreach ((string method, string route) in changes)
        {
            foreach (string origin in origins) yield return new TestCaseData(method, route, origin);
        }
    }

    [Test]
    public async Task ForeignHostIsRejectedOnEveryApiRoute(
        [Values("attacker.example", "attacker.example:5187", "127.0.0.1.nip.io", "192.168.1.20:5187")] string host,
        [Values("/api/v1/capabilities", Profiles, "/api/v1/calendar/agenda?day=2028-02-29",
            "/api/v1/calendar/window?day=2028-02-29", Feeds, Appointments + "/abc")] string route)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Get, route, host);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
            "A request addressed to a non-loopback host name is a DNS rebinding candidate and must be rejected before routing.");
    }

    [TestCase("Development")]
    [TestCase("Local")]
    [TestCase("Hybrid")]
    [TestCase("Cloud")]
    public async Task ForeignHostIsRejectedAndLoopbackHostIsServedForEveryProfile(string profile)
    {
        // Arrange
        DirectoryInfo directory = Directory.CreateTempSubdirectory("homeos-host-");
        try
        {
            await using var app = new IsolatedHost(profile, Path.Combine(directory.FullName, "test.db"), Guid.NewGuid().ToString());
            using HttpClient client = app.CreateClient();
            using HttpRequestMessage foreign = Build(HttpMethod.Get, "/api/v1/capabilities", "attacker.example");
            using HttpRequestMessage local = Build(HttpMethod.Get, "/api/v1/capabilities", "127.0.0.1:5187");

            // Act
            using HttpResponseMessage rejected = await client.SendAsync(foreign);
            using HttpResponseMessage served = await client.SendAsync(local);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(rejected.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
                    "The foreign host must be rejected whichever hosting profile is active.");
                Assert.That(served.StatusCode, Is.EqualTo(HttpStatusCode.OK),
                    "The loopback address must keep working for every hosting profile.");
            }
        }
        finally
        {
            directory.Delete(true);
        }
    }

    [Test]
    public async Task LoopbackHostNamesAreServed(
        [Values("localhost", "LOCALHOST", "localhost:5188", "127.0.0.1:5187", "[::1]:5187")] string host)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Get, "/api/v1/capabilities", host);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK),
            "Loopback names with any port must stay available so the Angular preview proxy and Playwright keep working.");
    }

    [TestCaseSource(nameof(ForeignOriginCases))]
    public async Task StateChangingRequestWithForeignOriginIsRejected(string method, string route, string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(new HttpMethod(method), route, origin: origin, withBody: true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden),
            "A state-changing request from any origin other than this site or a configured origin must be forbidden.");
    }

    [Test]
    public async Task ForeignOriginPostLeavesHouseholdUnchanged()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using JsonDocument? before = await client.GetFromJsonAsync<JsonDocument>(new Uri(Profiles, UriKind.Relative));
        using HttpRequestMessage attack = Build(HttpMethod.Post, Profiles, origin: "http://attacker.example", withBody: true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(attack);
        using JsonDocument? after = await client.GetFromJsonAsync<JsonDocument>(new Uri(Profiles, UriKind.Relative));
        using JsonDocument? problem = await response.Content.ReadFromJsonAsync<JsonDocument>();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "The forged cross-site profile creation must be refused.");
            Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("application/problem+json"),
                "Refusals should use the consistent Problem Details error shape.");
            Assert.That(problem!.RootElement.GetProperty("title").GetString(), Does.Contain("HomeOS"),
                "The refusal should tell the caller which site the request must come from.");
            Assert.That(after!.RootElement.GetArrayLength(), Is.EqualTo(before!.RootElement.GetArrayLength()),
                "A refused request must not create a profile.");
        }
    }

    [TestCase(null, "http://localhost")]
    [TestCase("LOCALHOST", "http://localhost")]
    [TestCase("127.0.0.1:5188", "http://127.0.0.1:5188")]
    [TestCase("[::1]:5188", "http://[::1]:5188")]
    public async Task SameOriginStateChangingRequestIsAccepted(string? host, string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Post, Profiles, host, origin, "same-origin", true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Created),
            "The dashboard, directly or through the preview proxy that forwards its Host header, must keep working.");
    }

    [TestCase("http://127.0.0.1:5188")]
    [TestCase("http://localhost:5188")]
    public async Task DashboardPreviewOriginIsAcceptedWhenTheProxyRewritesTheHost(string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Post, Profiles, "127.0.0.1:5187", origin, "same-origin", true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Created),
            "The Vite preview on port 5188 proxies to the API with the API's own Host, so its origin must be configured, or editing breaks.");
    }

    [TestCase("http://localhost:4200", HttpStatusCode.Created)]
    [TestCase("http://localhost:4201", HttpStatusCode.Forbidden)]
    public async Task OnlyConfiguredCrossOriginIsAccepted(string origin, HttpStatusCode expected)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using WebApplicationFactory<Program> configured = app.WithWebHostBuilder(builder =>
            builder.UseSetting("HomeOS:AllowedOrigins:0", "http://localhost:4200"));
        using HttpClient client = configured.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Post, Profiles, origin: origin, fetchSite: "same-site", withBody: true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(expected),
            "Only an origin listed in HomeOS:AllowedOrigins may write from outside this site.");
    }

    [TestCase(null, HttpStatusCode.Created)]
    [TestCase("same-origin", HttpStatusCode.Forbidden)]
    [TestCase("cross-site", HttpStatusCode.Forbidden)]
    public async Task BrowserRequestWithoutOriginIsRejectedButScriptedClientIsAccepted(string? fetchSite, HttpStatusCode expected)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Post, Profiles, fetchSite: fetchSite, withBody: true);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(expected),
            "Browsers always send Origin on writes, so a browser-marked request without it is forged. Clients without fetch metadata stay supported.");
    }

    [Test]
    public async Task ReadOnlyRequestsAreNotRestrictedByOrigin()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Build(HttpMethod.Get, Profiles, origin: "http://attacker.example");

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK),
                "Reads stay available because the browser blocks cross-origin responses that carry no CORS approval.");
            Assert.That(response.Headers.Contains("Access-Control-Allow-Origin"), Is.False,
                "The API must never approve cross-origin reads.");
        }
    }

    [Test]
    public async Task RejectionsLogNoRequestValues()
    {
        // Arrange
        const string originMarker = "synthetic-private-origin.example";
        const string hostMarker = "synthetic-private-host.example";
        ILogger logger = Substitute.For<ILogger>();
        logger.IsEnabled(Arg.Any<LogLevel>()).Returns(true);
        ILoggerProvider provider = Substitute.For<ILoggerProvider>();
        provider.CreateLogger(Arg.Any<string>()).Returns(logger);
        await using IsolatedHost isolated = new();
        using WebApplicationFactory<Program> host = isolated.WithWebHostBuilder(builder =>
            builder.ConfigureLogging(logging =>
            {
                logging.ClearProviders();
                logging.AddProvider(provider);
            }));
        using HttpClient client = host.CreateClient();
        using HttpRequestMessage forgedOrigin = Build(HttpMethod.Post, Profiles, origin: "http://" + originMarker, withBody: true);
        using HttpRequestMessage forgedHost = Build(HttpMethod.Get, Profiles, hostMarker);

        // Act
        using HttpResponseMessage forbidden = await client.SendAsync(forgedOrigin);
        using HttpResponseMessage badRequest = await client.SendAsync(forgedHost);
        string[] logs = logger.ReceivedCalls().Where(call => call.GetMethodInfo().Name == "Log")
            .Select(call => call.GetArguments()[2]?.ToString() ?? string.Empty).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(forbidden.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "The forged origin must reach the guard.");
            Assert.That(badRequest.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The forged host must reach host filtering.");
            Assert.That(logs, Has.Some.Contains("rejected"), "The guard should leave a diagnostic that a request was rejected.");
            Assert.That(logs, Has.None.Contains(originMarker), "Logs must not repeat the attacker-chosen origin.");
            Assert.That(logs, Has.None.Contains(hostMarker), "Logs must not repeat the attacker-chosen host.");
        }
    }
}
