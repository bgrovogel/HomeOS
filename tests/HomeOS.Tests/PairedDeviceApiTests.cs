using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class PairedDeviceApiTests
{
    private static readonly string[] OpenRoutes = ["GET /api/v1/health", "POST /api/v1/pairing", "GET /api/v1/devices/account/callback"];

    private static readonly string[] HealthFields = ["status=ok", "profile=Local"];

    private string folder = "";

    [SetUp]
    public void CreateFolder() => folder = Directory.CreateTempSubdirectory("homeos-paired-").FullName;

    [TearDown]
    public void DeleteFolder()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(folder, true);
    }

    private IsolatedHost Household(string profile = "Local") =>
        new(profile, Path.Combine(folder, "homeos.db"), "22222222-2222-2222-2222-222222222222") { Paired = false };

    private static HttpRequestMessage Write(HttpMethod method, string path, object? body = null)
    {
        HttpRequestMessage request = new(method, new Uri(path, UriKind.Relative));
        request.Headers.Add("Origin", "http://localhost");
        if (body is not null) request.Content = JsonContent.Create(body);
        return request;
    }

    private static async Task<HttpStatusCode> Pair(HttpClient client, string code, string name = "Kitchen Pi")
    {
        using HttpRequestMessage request = Write(HttpMethod.Post, "/api/v1/pairing", new { code, name });
        using HttpResponseMessage response = await client.SendAsync(request);
        return response.StatusCode;
    }

    private static async Task<HttpStatusCode> Status(HttpClient client, string path)
    {
        using HttpResponseMessage response = await client.GetAsync(new Uri(path, UriKind.Relative));
        return response.StatusCode;
    }

    private static string IssueCode(IsolatedHost app) => app.Services.GetRequiredService<HomeOS.Api.PairingCodes>().Issue();

    private static string Example(RoutePattern pattern) =>
        "/" + string.Join('/', pattern.PathSegments.Select(segment =>
            string.Concat(segment.Parts.Select(part => part is RoutePatternLiteralPart literal ? literal.Content : "sample"))));

    [Test]
    public async Task EveryApiRouteRefusesAnUnpairedBrowser([Values("Local", "Hybrid")] string profile)
    {
        // Arrange
        await using IsolatedHost app = Household(profile);
        await using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> piloted = app.WithWebHostBuilder(builder => builder.UseSetting("HomeOS:CameraPilot:Enabled", "true"));
        using HttpClient client = piloted.CreateClient();
        (string Method, string Path)[] routes = piloted.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .SelectMany(endpoint => (endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? [])
                .Select(method => (method, Example(endpoint.RoutePattern))))
            .ToArray();

        // Act
        List<string> open = [];
        foreach ((string method, string path) in routes)
        {
            using HttpRequestMessage request = Write(new HttpMethod(method), path);
            using HttpResponseMessage response = await client.SendAsync(request);
            if (response.StatusCode != HttpStatusCode.Unauthorized) open.Add($"{method} {path}");
        }

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(routes, Has.Length.GreaterThan(30), "The routes should have been discovered.");
            Assert.That(open, Is.EquivalentTo(OpenRoutes),
                "Only pairing, health and the sign-in return may answer an unpaired browser.");
        }
    }

    [Test]
    public async Task PairingWithTheIssuedCodeOpensTheHousehold()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient client = app.CreateClient();
        HttpStatusCode before = await Status(client, "/api/v1/capabilities");

        // Act
        HttpStatusCode paired = await Pair(client, IssueCode(app));
        JsonElement devices = await client.GetFromJsonAsync<JsonElement>(new Uri("/api/v1/pairing/devices", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(before, Is.EqualTo(HttpStatusCode.Unauthorized), "The browser should start unpaired.");
            Assert.That(paired, Is.EqualTo(HttpStatusCode.NoContent), "The issued code should pair.");
            Assert.That(devices[0].GetProperty("name").GetString(), Is.EqualTo("Kitchen Pi"), "The device should be listed by its name.");
            Assert.That(devices[0].GetProperty("current").GetBoolean(), Is.True, "The list should mark this browser.");
        }
    }

    [Test]
    public async Task AUsedCodeDoesNotPairASecondBrowser()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient first = app.CreateClient();
        using HttpClient second = app.CreateClient();
        string code = IssueCode(app);
        await Pair(first, code);

        // Act
        HttpStatusCode result = await Pair(second, code);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result, Is.EqualTo(HttpStatusCode.Unauthorized), "A used code should be refused.");
            Assert.That(await Status(second, "/api/v1/capabilities"), Is.EqualTo(HttpStatusCode.Unauthorized), "The second browser stays out.");
        }
    }

    [TestCase("")]
    [TestCase("bad\u0007name")]
    public async Task ABadNameIsRefusedWithoutSpendingTheCode(string name)
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient client = app.CreateClient();
        string code = IssueCode(app);

        // Act
        HttpStatusCode refused = await Pair(client, code, name);
        HttpStatusCode retried = await Pair(client, code);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(refused, Is.EqualTo(HttpStatusCode.BadRequest), "The name should be validated.");
            Assert.That(retried, Is.EqualTo(HttpStatusCode.NoContent), "A typing mistake in the name should not cost the code.");
        }
    }

    [Test]
    public async Task ARemovedDeviceGets401OnItsNextRequest()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient client = app.CreateClient();
        await Pair(client, IssueCode(app));
        JsonElement devices = await client.GetFromJsonAsync<JsonElement>(new Uri("/api/v1/pairing/devices", UriKind.Relative));
        using HttpRequestMessage removal = Write(HttpMethod.Delete, $"/api/v1/pairing/devices/{devices[0].GetProperty("id").GetGuid()}");

        // Act
        using HttpResponseMessage removed = await client.SendAsync(removal);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The device should be removed.");
            Assert.That(await Status(client, "/api/v1/capabilities"), Is.EqualTo(HttpStatusCode.Unauthorized), "Removal should apply at once.");
        }
    }

    [Test]
    public async Task APairedBrowserCanIssueACodeForAnother()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient first = app.CreateClient();
        using HttpClient second = app.CreateClient();
        await Pair(first, IssueCode(app));
        using HttpRequestMessage request = Write(HttpMethod.Post, "/api/v1/pairing/codes");

        // Act
        using HttpResponseMessage response = await first.SendAsync(request);
        string code = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;

        // Assert
        Assert.That(await Pair(second, code, "Phone"), Is.EqualTo(HttpStatusCode.NoContent), "The shared code should pair the phone.");
    }

    [Test]
    public async Task RemovingADeviceCancelsAnOutstandingCode()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient lost = app.CreateClient();
        using HttpClient intruder = app.CreateClient();
        await Pair(lost, IssueCode(app));
        using HttpRequestMessage request = Write(HttpMethod.Post, "/api/v1/pairing/codes");
        using HttpResponseMessage response = await lost.SendAsync(request);
        string kept = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
        JsonElement devices = await lost.GetFromJsonAsync<JsonElement>(new Uri("/api/v1/pairing/devices", UriKind.Relative));
        using HttpRequestMessage removal = Write(HttpMethod.Delete, $"/api/v1/pairing/devices/{devices[0].GetProperty("id").GetGuid()}");

        // Act
        using HttpResponseMessage removed = await lost.SendAsync(removal);
        HttpStatusCode result = await Pair(intruder, kept);

        // Assert
        Assert.That(result, Is.EqualTo(HttpStatusCode.Unauthorized), "A removed device must not keep a way back in.");
    }

    [Test]
    public async Task PairingFromAForeignOriginIsForbidden()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = new(HttpMethod.Post, new Uri("/api/v1/pairing", UriKind.Relative))
        {
            Content = JsonContent.Create(new { code = IssueCode(app), name = "Phone" })
        };
        request.Headers.Add("Origin", "http://attacker.example");

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "Another site must not pair a browser.");
    }

    [Test]
    public async Task HealthAnswersAnUnpairedProbeWithoutHouseholdData()
    {
        // Arrange
        await using IsolatedHost app = Household();
        using HttpClient client = app.CreateClient();

        // Act
        JsonElement health = await client.GetFromJsonAsync<JsonElement>(new Uri("/api/v1/health", UriKind.Relative));

        // Assert
        Assert.That(health.EnumerateObject().Select(field => $"{field.Name}={field.Value}"), Is.EqualTo(HealthFields),
            "Health should name only the profile.");
    }

    [TestCase("Development")]
    [TestCase("Local")]
    [TestCase("Hybrid")]
    [TestCase("Cloud")]
    public async Task HealthAnswersInEveryProfile(string profile)
    {
        // Arrange
        await using IsolatedHost app = Household(profile);
        using HttpClient client = app.CreateClient();

        // Act
        HttpStatusCode result = await Status(client, "/api/v1/health");

        // Assert
        Assert.That(result, Is.EqualTo(HttpStatusCode.OK), "The pilot waits on this route whatever it starts.");
    }

    [Test]
    public async Task ThePreviewNeedsNoPairing()
    {
        // Arrange
        await using IsolatedHost app = new() { Paired = false };
        using HttpClient client = app.CreateClient();

        // Act
        HttpStatusCode result = await Status(client, "/api/v1/capabilities");

        // Assert
        Assert.That(result, Is.EqualTo(HttpStatusCode.OK), "The sample preview should stay open on this computer.");
    }
}
