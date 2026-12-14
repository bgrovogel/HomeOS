using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CameraRelayApiTests
{
    private const string BrowserOrigin = "http://127.0.0.1:5488";
    private const string CameraRoot = "/api/v1/camera-pilot/";
    private static readonly string Code = new('a', 48);
    private static readonly string Proof = new('b', 48);

    [TestCase("working", HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.OK)]
    [TestCase("offline", HttpStatusCode.OK, HttpStatusCode.BadGateway, HttpStatusCode.OK)]
    [TestCase("unsafe", HttpStatusCode.OK, HttpStatusCode.BadGateway, HttpStatusCode.BadGateway)]
    [TestCase("denied", HttpStatusCode.BadGateway, HttpStatusCode.NotFound, HttpStatusCode.OK)]
    [TestCase("foreign", HttpStatusCode.BadGateway, HttpStatusCode.NotFound, HttpStatusCode.OK)]
    public async Task RelaysOnlyTheSelectedCameraAndClosesItsResources(string state, HttpStatusCode streamStatus,
        HttpStatusCode manifestStatus, HttpStatusCode snapshotStatus)
    {
        // Arrange
        await using var upstream = new CameraRelayProvider(state);
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-camera-relay-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:CameraPilot:AllowedEntity", "camera.sample_entry");
            });
            using HttpClient browser = app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri(BrowserOrigin) });
            browser.DefaultRequestHeaders.Add("Origin", BrowserOrigin);
            browser.DefaultRequestHeaders.Add("Sec-Fetch-Site", "same-origin");
            browser.DefaultRequestHeaders.Add("X-HomeOS-Camera-Proof", Proof);
            using HttpResponseMessage link = await browser.PutAsJsonAsync(new Uri("/api/v1/devices/connection", UriKind.Relative),
                new { url = upstream.Origin, token = HomeAssistantFixtures.LongLivedToken });
            link.EnsureSuccessStatusCode();
            using HttpResponseMessage pair = await browser.PostAsJsonAsync(Route("session"), new { code = Code, proof = Proof });
            pair.EnsureSuccessStatusCode();

            // Act
            using HttpResponseMessage camera = await browser.GetAsync(Route("camera"));
            using HttpResponseMessage snapshot = await browser.GetAsync(Route("snapshot"));
            using HttpResponseMessage stream = await browser.PostAsync(Route("stream"), null);
            Uri manifest = await ManifestAsync(stream);
            using HttpResponseMessage first = await browser.GetAsync(manifest);
            string playlist = await first.Content.ReadAsStringAsync();
            Uri chunk = Segment(playlist);
            using HttpResponseMessage segment = await browser.GetAsync(chunk);
            using HttpResponseMessage repeated = await browser.GetAsync(manifest);
            using HttpResponseMessage closed = await browser.DeleteAsync(Route("stream"));
            using HttpResponseMessage released = await browser.GetAsync(chunk);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                string view = await camera.Content.ReadAsStringAsync();
                Assert.That(view, Does.Contain("Sample entry").And.Not.Contain("camera.").And.Not.Contain("Other"),
                    "Only the configured camera label is published.");
                Assert.That(snapshot.StatusCode, Is.EqualTo(snapshotStatus), "Only an authenticated image can be returned.");
                Assert.That(stream.StatusCode, Is.EqualTo(streamStatus), "Provider negotiation must fail closed.");
                Assert.That(first.StatusCode, Is.EqualTo(manifestStatus), "Only confined manifests can be returned.");
                Assert.That(segment.StatusCode, Is.EqualTo(state == "working" ? HttpStatusCode.OK : HttpStatusCode.NotFound),
                    "Unmapped media never reaches the provider.");
                if (state == "working")
                {
                    Assert.That(await segment.Content.ReadAsByteArrayAsync(), Is.EqualTo(new byte[] { 1, 2, 3 }), "The media bytes should play unchanged.");
                    Assert.That(await repeated.Content.ReadAsStringAsync(), Is.EqualTo(playlist), "Existing playlist handles should stay stable.");
                    Assert.That(playlist, Does.Not.Contain("segment/1").And.Not.Contain(upstream.Origin),
                        "Only the opaque local media references should be visible.");
                }

                Assert.That(closed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Closing releases the active stream.");
                Assert.That(released.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Released media cannot be retrieved again.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    private static Uri Route(string suffix) => new(CameraRoot + suffix, UriKind.Relative);

    private static async Task<Uri> ManifestAsync(HttpResponseMessage result)
    {
        if (!result.IsSuccessStatusCode) return Route("media/unmapped");
        JsonElement response = await result.Content.ReadFromJsonAsync<JsonElement>();
        return new Uri(response.GetProperty("playlist").GetString()!, UriKind.Relative);
    }

    private static Uri Segment(string playlist) =>
        new(playlist.Split('\n').FirstOrDefault(line => line.StartsWith(CameraRoot, StringComparison.Ordinal)) ??
            CameraRoot + "media/unmapped", UriKind.Relative);
}
