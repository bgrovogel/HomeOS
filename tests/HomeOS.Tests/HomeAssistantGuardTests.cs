using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

/// <summary>Covers the Home Assistant routes with the S-M1 host and origin guard (B1 of the #50 review).</summary>
[TestFixture]
public sealed class HomeAssistantGuardTests
{
    private const string Devices = "/api/v1/devices";
    private const string Connection = "/api/v1/devices/connection";
    private const string Account = "/api/v1/devices/account";
    private const string Callback = "/api/v1/devices/account/callback?code=synthetic-code&state=unknown";

    private static HttpRequestMessage Request(string method, string route, string? host, string? origin)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), new Uri(route, UriKind.Relative));
        if (route == Connection && method == "PUT")
            request.Content = JsonContent.Create(new { url = HomeAssistantFixtures.Server, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp = true });
        if (host is not null) request.Headers.Host = host;
        if (origin is not null) request.Headers.TryAddWithoutValidation("Origin", origin);
        return request;
    }

    [Test]
    public async Task ForeignHostsAreRefusedOnEveryHomeAssistantRoute(
        [Values("GET " + Devices, "PUT " + Connection, "DELETE " + Connection, "POST " + Account, "GET " + Callback)] string route,
        [Values("attacker.example", "127.0.0.1.nip.io", "192.168.1.20:5187", "169.254.169.254")] string host)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();
        string[] parts = route.Split(' ');
        using HttpRequestMessage request = Request(parts[0], parts[1], host, parts[0] == "GET" ? null : "http://" + host);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);
        JsonElement status = await client.GetFromJsonAsync<JsonElement>(new Uri(Devices, UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A foreign Host is a DNS rebinding candidate and must be refused.");
            Assert.That(status.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "A refused request must not link, unlink or start a sign-in.");
            Assert.That(fake.Requests, Is.Empty, "A refused request must never make HomeOS contact Home Assistant or any other target.");
        }
    }

    [Test]
    public async Task ForeignOriginsAreForbiddenOnHomeAssistantWrites(
        [Values("PUT " + Connection, "DELETE " + Connection, "POST " + Account)] string route,
        [Values("http://attacker.example", "null", "http://localhost:9999")] string origin)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage linked = await client.PutAsJsonAsync(new Uri(Connection, UriKind.Relative),
            new { url = HomeAssistantFixtures.Server, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp = true });
        int before = fake.Requests.Count;
        string[] parts = route.Split(' ');
        using HttpRequestMessage request = Request(parts[0], parts[1], null, origin);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);
        JsonElement status = await client.GetFromJsonAsync<JsonElement>(new Uri(Devices, UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "A write from a foreign origin must be forbidden.");
            Assert.That(status.GetProperty("status").GetString(), Is.Not.EqualTo("disconnected"), "The existing link must survive a forbidden write.");
            Assert.That(fake.Requests, Has.Count.EqualTo(before), "A forbidden write must not cause any Home Assistant traffic.");
        }
    }
}
