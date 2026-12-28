using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantPreviewTests
{
    private static readonly string[] MainGroups = ["Cameras", "Lights", "Sensors", "Weather"];
    private static readonly Uri Connection = new("/api/v1/devices/connection", UriKind.Relative);

    [Test]
    public async Task DevelopmentLinksToTheSyntheticHomeAssistant()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.WithWebHostBuilder(builder => builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true")).CreateClient();

        // Act
        using HttpResponseMessage linked = await client.PutAsJsonAsync(Connection, new { url = "http://homeassistant.test:8123", token = "preview-token", confirmUnencryptedHttp = true });
        JsonElement snapshot = await linked.Content.ReadFromJsonAsync<JsonElement>();
        string[] groups = [.. snapshot.GetProperty("entities").EnumerateArray().Select(entry => entry.GetProperty("group").GetString()!).Distinct()];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("updated"), "The preview should read synthetic states.");
            Assert.That(snapshot.GetProperty("accountLinking").GetBoolean(), Is.True, "The preview offers simulated account linking.");
            Assert.That(groups, Is.SupersetOf(MainGroups), "The sample covers the main groups.");
        }
    }

    [Test]
    public async Task DevelopmentCanSimulateAnOfflineHomeAssistant()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.WithWebHostBuilder(builder => builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true")).CreateClient();

        // Act
        using HttpResponseMessage linked = await client.PutAsJsonAsync(Connection, new { url = "http://homeassistant.test:8123", token = "sample-offline", confirmUnencryptedHttp = true });
        JsonElement snapshot = await linked.Content.ReadFromJsonAsync<JsonElement>();

        // Assert
        Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("stale"), "The offline sample token should simulate a failed sync.");
    }

    [Test]
    public async Task DevelopmentSimulatesAccountLinking()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.WithWebHostBuilder(builder => builder.UseSetting("HomeOS:AllowedOrigins:0", "http://127.0.0.1:5288"))
            .CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var begin = new HttpRequestMessage(HttpMethod.Post, new Uri("/api/v1/devices/account", UriKind.Relative));
        begin.Headers.Add("Origin", "http://127.0.0.1:5288");

        // Act
        using HttpResponseMessage started = await client.SendAsync(begin);
        string location = (await started.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("location").GetString()!;
        string state = System.Web.HttpUtility.ParseQueryString(new Uri(location).Query)["state"]!;
        using HttpResponseMessage callback = await client.GetAsync(new Uri($"/api/v1/devices/account/callback?code=sample-code&state={state}", UriKind.Relative));
        using HttpResponseMessage rejected = await client.GetAsync(new Uri("/api/v1/devices/account/callback?code=wrong&state=x", UriKind.Relative));
        JsonElement snapshot = await client.GetFromJsonAsync<JsonElement>(new Uri("/api/v1/devices", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(location, Does.StartWith("http://homeassistant.test:8123/auth/authorize?"), "The preview uses a reserved test host.");
            Assert.That(callback.StatusCode, Is.EqualTo(HttpStatusCode.SeeOther), "The callback redirects to the dashboard.");
            Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=linked#settings"), "The sample code completes the link.");
            Assert.That(rejected.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "Other codes fail.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("updated"), "The simulated account reads states.");
        }
    }
}
