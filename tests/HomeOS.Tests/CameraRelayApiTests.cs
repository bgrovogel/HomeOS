using Microsoft.Extensions.DependencyInjection;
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
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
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

    [TestCase("working", HttpStatusCode.OK)]
    [TestCase("invalid-images", HttpStatusCode.BadGateway)]
    [TestCase("empty-images", HttpStatusCode.BadGateway)]
    [TestCase("held-images", HttpStatusCode.OK)]
    public async Task StreamsFramedImagesOnlyInThePairedBrowser(string scenario, HttpStatusCode expected)
    {
        // Arrange
        await using var upstream = new CameraRelayProvider(scenario);
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-image-relay-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
                builder.UseSetting("HomeOS:CameraPilot:AllowedEntities", "camera.images,camera.sample_entry");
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
            using JsonDocument inventory = await browser.GetFromJsonAsync<JsonDocument>(Route("cameras")) ?? throw new InvalidOperationException();
            string key = inventory.RootElement.EnumerateArray().Single(camera => !camera.GetProperty("live").GetBoolean()).GetProperty("key").GetString()!;
            Uri path = Route($"cameras/{key}/images");

            // Act
            browser.DefaultRequestHeaders.Remove("X-HomeOS-Camera-Proof");
            using HttpResponseMessage denied = await browser.PostAsync(path, null);
            browser.DefaultRequestHeaders.Add("X-HomeOS-Camera-Proof", Proof);
            if (scenario == "held-images")
            {
                string neighbor = inventory.RootElement.EnumerateArray().Single(camera => camera.GetProperty("live").GetBoolean()).GetProperty("key").GetString()!;
                await AssertHeldImageStreamAsync(browser, path, key, neighbor, upstream);
                return;
            }
            using HttpResponseMessage accepted = await browser.PostAsync(path, null);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(denied.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "A cookie alone must not authorize image media.");
                Assert.That(accepted.StatusCode, Is.EqualTo(expected), "The paired relay only opens a valid upstream image stream.");
                if (expected != HttpStatusCode.OK) return;
                Assert.That(accepted.Content.Headers.ContentType?.MediaType, Is.EqualTo("application/octet-stream"), "The relay rewrites multipart input to framed images.");
                Assert.That(await accepted.Content.ReadAsByteArrayAsync(), Is.EqualTo(new byte[] { 1, 0, 0, 0, 3, 97, 98, 99, 2, 0, 0, 0, 4, 100, 101, 102, 103 }),
                    "Both trusted image frames arrive with format and size prefixes.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    private static async Task AssertHeldImageStreamAsync(HttpClient browser, Uri path, string key, string neighbor, CameraRelayProvider provider)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using HttpResponseMessage hls = await browser.PostAsync(Route($"cameras/{neighbor}/stream"), null, timeout.Token);
        Uri manifest = await ManifestAsync(hls);
        using var open = new HttpRequestMessage(HttpMethod.Post, path);
        using HttpResponseMessage images = await browser.SendAsync(open, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        await using Stream frames = await images.Content.ReadAsStreamAsync(timeout.Token);
        byte[] first = new byte[8];
        await frames.ReadExactlyAsync(first, timeout.Token);

        using HttpResponseMessage closed = await browser.DeleteAsync(Route($"cameras/{key}/stream"), timeout.Token);
        await provider.ImageProviderStopped.Task.WaitAsync(timeout.Token);
        using HttpResponseMessage stillPlaying = await browser.GetAsync(manifest, timeout.Token);
        using var reopen = new HttpRequestMessage(HttpMethod.Post, path);
        using HttpResponseMessage reopened = await browser.SendAsync(reopen, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        using HttpResponseMessage finished = await browser.DeleteAsync(Route($"cameras/{key}/stream"), timeout.Token);

        using (Assert.EnterMultipleScope())
        {
            Assert.That(first, Is.EqualTo(new byte[] { 1, 0, 0, 0, 3, 97, 98, 99 }), "A frame arrives before the upstream body completes.");
            Assert.That(closed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Close waits for the upstream reader to release.");
            Assert.That(stillPlaying.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Closing the image stream leaves HLS running.");
            Assert.That(reopened.StatusCode, Is.EqualTo(HttpStatusCode.OK), "An immediate reopen can use the released slot.");
            Assert.That(finished.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The new stream can also be released.");
        }
    }

    private static readonly string OperatorCode = new('8', 48);
    private static readonly string[] ForwardedQueries = ["?_HLS_msn=4&_HLS_part=1&_HLS_skip=YES", ""];

    [Test]
    public async Task RestrictingADisplayClosesOldMediaAndBlocksDirectCameraRoutes()
    {
        // Arrange
        await using var upstream = new CameraRelayProvider("working");
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-multi-camera-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:CameraPilot:ManagerCode", OperatorCode);
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
                builder.UseSetting("HomeOS:CameraPilot:AllowedEntities", "camera.sample_entry,camera.other,camera.third,camera.images");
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

            using HttpClient owner = app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri(BrowserOrigin) });
            owner.DefaultRequestHeaders.Add("Origin", BrowserOrigin);
            owner.DefaultRequestHeaders.Add("Sec-Fetch-Site", "same-origin");
            owner.DefaultRequestHeaders.Add("X-HomeOS-Display-Manager", OperatorCode);
            JsonElement list = await owner.GetFromJsonAsync<JsonElement>(Route("displays"));
            string[] keys = [.. list.GetProperty("cameras").EnumerateArray().Select(camera => camera.GetProperty("key").GetString()!)];
            await SetAccessAsync(owner, list, keys);
            using HttpResponseMessage open = await browser.PostAsync(Route("stream"), null);
            Uri manifest = await ManifestAsync(open);

            // Act
            JsonElement current = await owner.GetFromJsonAsync<JsonElement>(Route("displays"));
            await SetAccessAsync(owner, current, [keys[1]]);
            JsonElement filtered = await browser.GetFromJsonAsync<JsonElement>(Route("cameras"));
            using HttpResponseMessage previous = await browser.GetAsync(manifest);
            using HttpResponseMessage snapshot = await browser.GetAsync(Route("snapshot"));
            using HttpResponseMessage legacy = await browser.PostAsync(Route("stream"), null);
            using HttpResponseMessage video = await browser.PostAsync(Route($"cameras/{keys[0]}/stream"), null);
            using HttpResponseMessage images = await browser.PostAsync(Route($"cameras/{keys[3]}/images"), null);
            using HttpResponseMessage allowed = await browser.PostAsync(Route($"cameras/{keys[1]}/stream"), null);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(filtered.GetArrayLength(), Is.EqualTo(1), "Only the selected camera should appear.");
                Assert.That(previous.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "A saved playlist must stop working.");
                Assert.That(snapshot.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "The default snapshot must respect permissions.");
                Assert.That(legacy.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "The default stream must respect permissions.");
                Assert.That(video.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Knowing the old key cannot open video.");
                Assert.That(images.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Image streams need their own grant.");
                Assert.That(allowed.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The permitted stream should still open.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    private static async Task SetAccessAsync(HttpClient owner, JsonElement list, string[] cameras)
    {
        JsonElement row = list.GetProperty("displays")[0];
        using HttpResponseMessage saved = await owner.PutAsJsonAsync(Route($"displays/{row.GetProperty("id").GetGuid()}"),
            new { name = "Kitchen", cameras, version = row.GetProperty("version").GetGuid() });
        saved.EnsureSuccessStatusCode();
    }

    [Test]
    public async Task LowDelayPlaylistRequestsReachTheProvider()
    {
        // Arrange
        await using var upstream = new CameraRelayProvider("working");
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-low-delay-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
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
            using HttpResponseMessage stream = await browser.PostAsync(Route("stream"), null);
            Uri manifest = await ManifestAsync(stream);

            // Act
            using HttpResponseMessage waited = await browser.GetAsync(
                new Uri(manifest.OriginalString + "?_HLS_msn=4&_HLS_part=1&_HLS_skip=YES&authSig=forged&_HLS_msn_x=9", UriKind.Relative));
            using HttpResponseMessage junk = await browser.GetAsync(new Uri(manifest.OriginalString + "?_HLS_msn=abc", UriKind.Relative));

            // Assert
            Assert.That(upstream.ManifestQueries, Is.EqualTo(ForwardedQueries),
                "Only well formed low-delay requests should be passed on.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task RemovingTheDeviceEndsItsOpenImageStream()
    {
        // Arrange
        await using var upstream = new CameraRelayProvider("endless-images");
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-image-removal-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
                builder.UseSetting("HomeOS:CameraPilot:AllowedEntities", "camera.images");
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
            using JsonDocument inventory = await browser.GetFromJsonAsync<JsonDocument>(Route("cameras")) ?? throw new InvalidOperationException();
            string key = inventory.RootElement.EnumerateArray().Single().GetProperty("key").GetString()!;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            using var open = new HttpRequestMessage(HttpMethod.Post, Route($"cameras/{key}/images"));
            using HttpResponseMessage images = await browser.SendAsync(open, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            await using Stream frames = await images.Content.ReadAsStreamAsync(timeout.Token);
            await frames.ReadExactlyAsync(new byte[8], timeout.Token);

            // Act
            app.Services.GetRequiredService<HomeOS.Api.DeviceStore>().RemoveAll();

            // Assert
            Assert.That(async () => await frames.CopyToAsync(Stream.Null, timeout.Token), Throws.Nothing,
                "Removing a device must end the pictures it is receiving.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task TwoCameraStreamsAreIndependentAndCapped(bool holdNegotiations)
    {
        // Arrange
        await using var upstream = new CameraRelayProvider("working");
        await upstream.StartAsync();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-multi-camera-");
        try
        {
            await using var root = new IsolatedHost("Local", Path.Combine(folder.FullName, "pilot.db"), Guid.NewGuid().ToString());
            await using WebApplicationFactory<Program> app = root.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("HomeOS:CameraPilot:PairingCode", Code);
                builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", "true");
                builder.UseSetting("HomeOS:CameraPilot:AllowedEntities", "camera.sample_entry,camera.other,camera.third,camera.images");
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
            JsonElement entries = await browser.GetFromJsonAsync<JsonElement>(Route("cameras"));
            string[] keys = [.. entries.EnumerateArray().Where(camera => camera.GetProperty("live").GetBoolean()).Select(camera => camera.GetProperty("key").GetString()!)];
            string imageKey = entries.EnumerateArray().Single(camera => !camera.GetProperty("live").GetBoolean()).GetProperty("key").GetString()!;
            if (holdNegotiations)
            {
                await CheckPendingLimitAsync(browser, keys, upstream);
                await CheckMixedLimitAsync(browser, keys, upstream);
            }
            using HttpResponseMessage first = await browser.PostAsync(Route($"cameras/{keys[0]}/stream"), null);
            using HttpResponseMessage second = await browser.PostAsync(Route($"cameras/{keys[1]}/stream"), null);
            using HttpResponseMessage third = await browser.PostAsync(Route($"cameras/{keys[2]}/stream"), null);
            using HttpResponseMessage imageWhileFull = await browser.PostAsync(Route($"cameras/{imageKey}/images"), null);
            Uri firstManifest = await ManifestAsync(first);
            Uri secondManifest = await ManifestAsync(second);
            using HttpResponseMessage close = await browser.DeleteAsync(Route($"cameras/{keys[0]}/stream"));
            using HttpResponseMessage stopped = await browser.GetAsync(firstManifest);
            using HttpResponseMessage surviving = await browser.GetAsync(secondManifest);
            using HttpResponseMessage replacement = await browser.PostAsync(Route($"cameras/{keys[2]}/stream"), null);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(entries.GetArrayLength(), Is.EqualTo(4), "The wall lists all approved cameras.");
                Assert.That(entries.ToString(), Does.Not.Contain("camera."), "Selection uses opaque keys.");
                Assert.That(first.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The first stream starts.");
                Assert.That(second.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The second stream starts independently.");
                Assert.That(third.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "A third stream cannot exceed the pilot limit.");
                Assert.That(imageWhileFull.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "Images and HLS share the playback limit.");
                Assert.That(close.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A camera can release its own stream.");
                Assert.That(stopped.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Closed resources are unavailable.");
                Assert.That(surviving.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The other camera continues serving video.");
                Assert.That(replacement.StatusCode, Is.EqualTo(HttpStatusCode.OK), "A freed slot can play another camera.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    private static async Task CheckPendingLimitAsync(HttpClient browser, string[] keys, CameraRelayProvider upstream)
    {
        var reached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        int pending = 0;
        upstream.PauseStreamRequests = async token =>
        {
            if (Interlocked.Increment(ref pending) >= 2) reached.TrySetResult();
            await release.Task.WaitAsync(token);
        };

        Task<HttpResponseMessage> first = browser.PostAsync(Route($"cameras/{keys[0]}/stream"), null);
        Task<HttpResponseMessage> second = browser.PostAsync(Route($"cameras/{keys[1]}/stream"), null);
        try
        {
            await reached.Task.WaitAsync(TimeSpan.FromSeconds(6));
            using HttpResponseMessage duplicate = await browser.PostAsync(Route($"cameras/{keys[0]}/stream"), null);
            using HttpResponseMessage close = await browser.DeleteAsync(Route($"cameras/{keys[0]}/stream"));
            using HttpResponseMessage third = await browser.PostAsync(Route($"cameras/{keys[2]}/stream"), null);
            using (Assert.EnterMultipleScope())
            {
                Assert.That(duplicate.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "A pending camera cannot start another negotiation.");
                Assert.That(close.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A pending camera can be closed.");
                Assert.That(third.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "Closing must not free the negotiation slot before its provider call ends.");
                Assert.That(pending, Is.EqualTo(2), "Only two provider negotiations may be in flight.");
            }
        }
        finally
        {
            release.TrySetResult();
        }

        using HttpResponseMessage closed = await first;
        using HttpResponseMessage surviving = await second;
        using HttpResponseMessage reset = await browser.DeleteAsync(Route($"cameras/{keys[1]}/stream"));
        using (Assert.EnterMultipleScope())
        {
            Assert.That(closed.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "The closed pending stream cannot become active.");
            Assert.That(surviving.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The other negotiation can finish.");
            Assert.That(reset.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The remaining stream releases its slot.");
        }
    }

    private static async Task CheckMixedLimitAsync(HttpClient browser, string[] keys, CameraRelayProvider upstream)
    {
        upstream.PauseStreamRequests = null;
        using HttpResponseMessage playing = await browser.PostAsync(Route($"cameras/{keys[0]}/stream"), null);
        playing.EnsureSuccessStatusCode();
        var reached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        upstream.PauseStreamRequests = async token =>
        {
            reached.TrySetResult();
            await release.Task.WaitAsync(token);
        };
        Task<HttpResponseMessage> pending = browser.PostAsync(Route($"cameras/{keys[1]}/stream"), null);
        try
        {
            await reached.Task.WaitAsync(TimeSpan.FromSeconds(6));
            using HttpResponseMessage closed = await browser.DeleteAsync(Route($"cameras/{keys[1]}/stream"));
            using HttpResponseMessage third = await browser.PostAsync(Route($"cameras/{keys[2]}/stream"), null);
            using (Assert.EnterMultipleScope())
            {
                Assert.That(closed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A pending camera can be closed.");
                Assert.That(third.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "One playing and one pending camera fill both relay slots.");
            }
        }
        finally
        {
            release.TrySetResult();
        }

        using HttpResponseMessage pendingResult = await pending;
        using HttpResponseMessage reset = await browser.DeleteAsync(Route($"cameras/{keys[0]}/stream"));
        using (Assert.EnterMultipleScope())
        {
            Assert.That(pendingResult.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "A closed negotiation cannot publish a stream.");
            Assert.That(reset.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The still-playing slot can close independently.");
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
