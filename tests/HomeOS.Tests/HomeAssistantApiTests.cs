using Microsoft.AspNetCore.Hosting;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HomeOS.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Time.Testing;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantApiTests
{
    private static readonly Uri Devices = new("/api/v1/devices", UriKind.Relative);
    private static readonly Uri Connection = new("/api/v1/devices/connection", UriKind.Relative);
    private static readonly Uri Account = new("/api/v1/devices/account", UriKind.Relative);
    private static readonly JsonSerializerOptions Web = JsonSerializerOptions.Web;
    private static readonly string[] NoReferrer = ["no-referrer"];

    internal static FakeTimeProvider Clock() => new(new DateTimeOffset(2028, 2, 29, 18, 0, 0, TimeSpan.Zero));

    internal static Task<HttpResponseMessage> LinkTokenAsync(HttpClient client, string url = HomeAssistantFixtures.Server + "/lovelace/0",
        string? token = HomeAssistantFixtures.LongLivedToken) =>
        client.PutAsJsonAsync(Connection, new { url, token, confirmUnencryptedHttp = true });

    internal static async Task<JsonElement> ReadAsync(HttpClient client)
    {
        using HttpResponseMessage response = await client.GetAsync(Devices);
        return JsonElement.Parse(await response.Content.ReadAsStringAsync());
    }

    internal static async Task<JsonElement> AwaitStatusAsync(HttpClient client, string status)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (true)
        {
            JsonElement current = await ReadAsync(client);
            if (current.GetProperty("status").GetString() == status) return current;
            await Task.Delay(20, deadline.Token);
        }
    }

    private sealed record Shown(string Name, string Value, string Group, bool Camera, bool Native);

    private static Shown[] Entities(JsonElement snapshot) =>
        snapshot.GetProperty("entities").Deserialize<Shown[]>(Web)!;

    private static Shown[] ExpectedShown =>
        [.. EntitySummaryTests.Expected.Select(item => new Shown(item.Name, item.Value, item.Group, item.Group == "Cameras", item.Native))];

    private static string IdOf(JsonElement snapshot, string name) => snapshot.GetProperty("entities").EnumerateArray()
        .Single(item => item.GetProperty("name").GetString() == name).GetProperty("id").GetString()!;

    internal static async Task<string> BeginAsync(HttpClient client, string origin = "http://127.0.0.1:5288")
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Account);
        request.Headers.Add("Origin", origin);
        using HttpResponseMessage response = await client.SendAsync(request);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("location").GetString()!;
    }

    internal static Uri Callback(string location, string? code = HomeAssistantFixtures.AuthorizationCode)
    {
        string state = System.Web.HttpUtility.ParseQueryString(new Uri(location).Query)["state"]!;
        string query = code is null ? $"state={state}" : $"code={code}&state={state}";
        return new Uri($"/api/v1/devices/account/callback?{query}", UriKind.Relative);
    }

    [Test]
    public async Task UnlinkedHomeAssistantReportsDisconnected()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, server: "");
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(Devices);
        JsonElement snapshot = await response.Content.ReadFromJsonAsync<JsonElement>();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "No link should report Disconnected.");
            Assert.That(snapshot.GetProperty("connectionMethod").GetString(), Is.EqualTo("none"), "An unlinked installation should report no connection method.");
            Assert.That(snapshot.GetProperty("accountLinking").GetBoolean(), Is.False, "Account linking needs a configured server.");
            Assert.That(Entities(snapshot), Is.Empty, "No link should show no entities.");
            Assert.That(response.Headers.CacheControl?.NoStore, Is.True, "Device state should not be cached.");
            Assert.That(fake.Requests, Is.Empty, "An unlinked installation should not contact Home Assistant.");
        }
    }

    [Test]
    public async Task ManualTokenLinkSummarizesStatesWithoutExposingSecrets()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        var logs = new RecordedLogs();
        await using var app = new HomeAssistantHost(fake, logs: logs);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage linked = await LinkTokenAsync(client);
        string body = await linked.Content.ReadAsStringAsync();
        JsonElement snapshot = await ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(linked.StatusCode, Is.EqualTo(HttpStatusCode.OK), "A valid server and token should link.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("updated"), "A successful read should report Updated.");
            Assert.That(snapshot.GetProperty("connectionMethod").GetString(), Is.EqualTo("token"), "A manual connection should report that it uses a token.");
            Assert.That(snapshot.GetProperty("updatedAt").GetDateTimeOffset(), Is.Not.EqualTo(default(DateTimeOffset)),
                "Updated data should carry its refresh time.");
            Assert.That(Entities(snapshot), Is.EqualTo(ExpectedShown),
                "Parsed states should match the legacy summary, with the temperature formatted like JavaScript.");
            Assert.That(fake.Requests, Has.Some.EqualTo($"GET {HomeAssistantFixtures.Server}/api/states Bearer {HomeAssistantFixtures.LongLivedToken}"),
                "The state list should be read from the server origin with the bearer token.");
            Assert.That(body + JsonSerializer.Serialize(snapshot), Does.Not.Contain(HomeAssistantFixtures.LongLivedToken).And.Not.Contain("ha.test"),
                "Responses must not include the token or server address.");
            Assert.That(string.Join('\n', logs.Lines), Does.Not.Contain(HomeAssistantFixtures.LongLivedToken).And.Not.Contain("ha.test"),
                "Logs must not include the token or server address.");
        }
    }

    [Test]
    public async Task DeviceIdentifiersSurviveRenamesAndNeverRevealEntityIds()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage first = await LinkTokenAsync(client);
        JsonElement before = await ReadAsync(client);

        // Act
        fake.StatesBody = HomeAssistantFixtures.States.Replace("Front door", "Doorbell", StringComparison.Ordinal);
        using HttpResponseMessage second = await LinkTokenAsync(client);
        JsonElement after = await ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(IdOf(after, "Doorbell"), Is.EqualTo(IdOf(before, "Front door")), "A rename should keep the identifier.");
            Assert.That(before.GetProperty("entities").EnumerateArray().Select(item => item.GetProperty("id").GetString()),
                Is.Unique.And.All.Match("^[0-9a-f]{64}$"), "Every entity needs its own opaque identifier.");
            Assert.That(before.GetRawText() + after.GetRawText(), Does.Not.Contain("camera.").And.Not.Contain("light.porch"),
                "Entity identifiers, including those of cameras, stay on the server.");
        }
    }

    [TestCase(null)]
    [TestCase(false)]
    public async Task ManualTokenLinkIsRefusedUnlessTheServerAllowsIt(bool? setting)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, manualToken: setting);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage linked = await LinkTokenAsync(client);
        JsonElement snapshot = await ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(linked.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "A long-lived token needs the server's permission.");
            Assert.That(snapshot.GetProperty("manualToken").GetBoolean(), Is.False, "The dashboard should know not to offer the token form.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "A refused link must not be saved.");
            Assert.That(fake.Requests, Is.Empty, "A refused token must not be sent anywhere.");
        }
    }

    [TestCase("")]
    [TestCase("1")]
    [TestCase("yes")]
    public async Task AnUnreadableManualTokenSettingCountsAsOff(string setting)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, manualToken: null);
        using HttpClient client = app.Factory.WithWebHostBuilder(builder =>
            builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", setting)).CreateClient();

        // Act
        using HttpResponseMessage status = await client.GetAsync(Devices);
        using HttpResponseMessage linked = await LinkTokenAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(status.StatusCode, Is.EqualTo(HttpStatusCode.OK), "A typo in the setting must not break the device pages.");
            Assert.That(linked.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "Only the word true turns manual tokens on.");
        }
    }

    [TestCase(false, "disconnected")]
    [TestCase(true, "updated")]
    public async Task RemoteHttpManualLinkRequiresExplicitConfirmation(bool previouslyLinked, string expectedStatus)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();
        if (previouslyLinked)
        {
            using HttpResponseMessage initialLink = await LinkTokenAsync(client);
            initialLink.EnsureSuccessStatusCode();
        }

        int requestCount = fake.Requests.Count;

        // Act
        using HttpResponseMessage response = await client.PutAsJsonAsync(Connection,
            new { url = "http://other.test:8123", token = HomeAssistantFixtures.LongLivedToken });
        JsonElement snapshot = await ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
                "A new or replacement remote HTTP link requires explicit confirmation.");
            Assert.That(fake.Requests, Has.Count.EqualTo(requestCount), "A rejected link must not send any request.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo(expectedStatus),
                "A rejected link must keep the existing connection state.");
        }
    }

    [TestCase("ftp://ha.test", HomeAssistantFixtures.LongLivedToken)]
    [TestCase("http://user:secret@ha.test", HomeAssistantFixtures.LongLivedToken)]
    [TestCase("ha.test:8123", HomeAssistantFixtures.LongLivedToken)]
    [TestCase("", HomeAssistantFixtures.LongLivedToken)]
    [TestCase(HomeAssistantFixtures.Server, "")]
    [TestCase(HomeAssistantFixtures.Server, " ")]
    [TestCase(HomeAssistantFixtures.Server, null)]
    [TestCase(null, HomeAssistantFixtures.LongLivedToken)]
    public async Task InvalidManualLinksAreRejected(string? url, string? token)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PutAsJsonAsync(Connection, new { url, token, confirmUnencryptedHttp = true });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Unsafe or incomplete links should be rejected.");
            Assert.That(fake.Requests, Is.Empty, "A rejected link should not contact any server.");
        }
    }

    [Test]
    public async Task OverlongLinksAreRejected()
    {
        // Arrange
        await using var app = new HomeAssistantHost(new FakeHomeAssistant());
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage longUrl = await LinkTokenAsync(client, HomeAssistantFixtures.Server + "/" + new string('a', 2100));
        using HttpResponseMessage longToken = await LinkTokenAsync(client, token: new string('t', 8200));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(longUrl.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "An overlong address should be rejected.");
            Assert.That(longToken.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "An overlong token should be rejected.");
        }
    }

    [TestCase(HttpStatusCode.ServiceUnavailable, null)]
    [TestCase(HttpStatusCode.Unauthorized, null)]
    [TestCase(HttpStatusCode.OK, "{\"not\":\"a list\"}")]
    [TestCase(HttpStatusCode.OK, "[{\"state\":\"on\"}]")]
    [TestCase(HttpStatusCode.OK, "[{\"entity_id\":\"light.desk\",\"state\":3}]")]
    [TestCase(HttpStatusCode.OK, "[{\"entity_id\":\"light.desk\",\"state\":\"on\",\"attributes\":[]}]")]
    [TestCase(HttpStatusCode.OK, "[1]")]
    [TestCase(HttpStatusCode.OK, "not json")]
    [TestCase(HttpStatusCode.Found, null)]
    public async Task FailedRefreshKeepsTheLastStatesAndRecovers(HttpStatusCode status, string? failure)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        FakeTimeProvider clock = Clock();
        await using var app = new HomeAssistantHost(fake, clock);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage linked = await LinkTokenAsync(client);
        DateTimeOffset firstUpdate = (await ReadAsync(client)).GetProperty("updatedAt").GetDateTimeOffset();

        // Act
        fake.StatesStatus = status;
        fake.StatesBody = failure ?? HomeAssistantFixtures.States;
        if (status == HttpStatusCode.Unauthorized) fake.StatesBody = HomeAssistantFixtures.States;
        clock.Advance(TimeSpan.FromSeconds(30));
        JsonElement stale = await AwaitStatusAsync(client, "stale");
        fake.StatesStatus = HttpStatusCode.OK;
        fake.StatesBody = HomeAssistantFixtures.States;
        clock.Advance(TimeSpan.FromSeconds(30));
        JsonElement recovered = await AwaitStatusAsync(client, "updated");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Entities(stale), Is.EqualTo(ExpectedShown), "A failed refresh should keep the last good states.");
            Assert.That(stale.GetProperty("updatedAt").GetDateTimeOffset(), Is.EqualTo(firstUpdate),
                "Stale data should keep the time of the last successful refresh.");
            Assert.That(recovered.GetProperty("updatedAt").GetDateTimeOffset(), Is.GreaterThan(firstUpdate),
                "The next successful refresh should update the time.");
        }
    }

    [Test]
    public async Task UnreachableServerOnLinkReportsStaleWithoutStates()
    {
        // Arrange
        var fake = new FakeHomeAssistant { Unreachable = true };
        var logs = new RecordedLogs();
        await using var app = new HomeAssistantHost(fake, logs: logs);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage linked = await LinkTokenAsync(client);
        JsonElement snapshot = await linked.Content.ReadFromJsonAsync<JsonElement>();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(linked.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The link is saved even when the first read fails, as in the legacy dashboard.");
            Assert.That(snapshot.GetProperty("connectionMethod").GetString(), Is.EqualTo("token"), "A failed refresh should preserve the connection method.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("stale"), "A failed first read should report a failed sync.");
            Assert.That(Entities(snapshot), Is.Empty, "There are no earlier states to keep.");
            Assert.That(logs.Lines, Has.Some.Contains("Home Assistant refresh failed"), "Failures should leave a structured diagnostic.");
        }
    }

    [Test]
    public async Task DisconnectStopsReadingHomeAssistant()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        FakeTimeProvider clock = Clock();
        await using var app = new HomeAssistantHost(fake, clock);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage linked = await LinkTokenAsync(client);

        // Act
        using HttpResponseMessage removed = await client.DeleteAsync(Connection);
        int reads = fake.Requests.Count;
        clock.Advance(TimeSpan.FromSeconds(90));
        JsonElement snapshot = await AwaitStatusAsync(client, "disconnected");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Disconnect should succeed.");
            Assert.That(Entities(snapshot), Is.Empty, "Disconnect should clear the states.");
            Assert.That(fake.Requests, Has.Count.EqualTo(reads), "No request should reach Home Assistant after disconnect.");
        }
    }

    [Test]
    public async Task AccountLinkingExchangesTheCodeAndRejectsReplay()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();

        // Act
        string location = await BeginAsync(client);
        System.Collections.Specialized.NameValueCollection query = System.Web.HttpUtility.ParseQueryString(new Uri(location).Query);
        using HttpResponseMessage callback = await client.GetAsync(Callback(location));
        JsonElement snapshot = await ReadAsync(client);
        using HttpResponseMessage replay = await client.GetAsync(Callback(location));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(location, Does.StartWith(HomeAssistantFixtures.Server + "/auth/authorize?"), "Sign-in starts at the configured server.");
            Assert.That(query["client_id"], Is.EqualTo("http://127.0.0.1:5288/"), "The dashboard origin identifies the client.");
            Assert.That(query["redirect_uri"], Is.EqualTo("http://127.0.0.1:5288/api/v1/devices/account/callback"),
                "Home Assistant returns to the dashboard callback.");
            Assert.That(query["response_type"], Is.EqualTo("code"), "The authorization-code flow is used.");
            Assert.That(query["state"], Has.Length.EqualTo(64), "The state is 32 random bytes in hexadecimal.");
            Assert.That(callback.StatusCode, Is.EqualTo(HttpStatusCode.SeeOther), "The callback redirects back to the dashboard.");
            Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=linked#settings"), "A completed link reports success.");
            Assert.That(callback.Headers.CacheControl?.NoStore, Is.True, "The callback must not be cached.");
            Assert.That(callback.Headers.GetValues("Referrer-Policy"), Is.EqualTo(NoReferrer), "The code must not leak through the referrer.");
            Assert.That(fake.TokenForms.First(), Does.Contain("client_id=http%3A%2F%2F127.0.0.1%3A5288%2F"), "The exchange uses the same client.");
            Assert.That(snapshot.GetProperty("connectionMethod").GetString(), Is.EqualTo("account"), "An OAuth connection should report that it uses account sign-in.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("updated"), "The linked account should read states.");
            Assert.That(fake.Requests, Has.Some.EndsWith($"Bearer {HomeAssistantFixtures.FirstAccessToken}"), "The exchanged access token is used.");
            Assert.That(replay.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "A state can only be used once.");
        }
    }

    [Test]
    public async Task AccountLinkingRefreshesExpiredAccessTokens()
    {
        // Arrange
        var fake = new FakeHomeAssistant { ExpiresIn = 120 };
        FakeTimeProvider clock = Clock();
        await using var app = new HomeAssistantHost(fake, clock);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage callback = await client.GetAsync(Callback(await BeginAsync(client)));

        // Act
        clock.Advance(TimeSpan.FromSeconds(30));
        clock.Advance(TimeSpan.FromSeconds(30));
        clock.Advance(TimeSpan.FromSeconds(30));
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (!fake.Requests.Any(line => line.EndsWith(HomeAssistantFixtures.SecondAccessToken, StringComparison.Ordinal)))
            await Task.Delay(20, deadline.Token);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(fake.TokenForms.Last(), Does.Contain("grant_type=refresh_token").And.Contain($"refresh_token={HomeAssistantFixtures.RefreshToken}"),
                "An access token near expiry is refreshed with the protected refresh token.");
            Assert.That((await ReadAsync(client)).GetProperty("status").GetString(), Is.EqualTo("updated"), "The refreshed token keeps the link working.");
        }
    }

    [TestCase("missing-code")]
    [TestCase("unknown-state")]
    [TestCase("rejected-code")]
    [TestCase("no-refresh-token")]
    [TestCase("expired")]
    [TestCase("unreachable")]
    public async Task FailedAccountLinkingRedirectsWithFailure(string failure)
    {
        // Arrange
        var fake = new FakeHomeAssistant { RejectCodes = failure == "rejected-code", OmitRefreshToken = failure == "no-refresh-token" };
        FakeTimeProvider clock = Clock();
        await using var app = new HomeAssistantHost(fake, clock);
        using HttpClient client = app.CreateClient();
        string location = await BeginAsync(client);
        Uri callback = failure switch
        {
            "missing-code" => Callback(location, null),
            "unknown-state" => new Uri("/api/v1/devices/account/callback?code=synthetic-code&state=unknown", UriKind.Relative),
            _ => Callback(location),
        };
        if (failure == "expired") clock.Advance(TimeSpan.FromMinutes(11));
        fake.Unreachable = failure == "unreachable";

        // Act
        using HttpResponseMessage response = await client.GetAsync(callback);
        fake.Unreachable = false;
        JsonElement snapshot = await ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "A failed sign-in reports failure.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "A failed sign-in leaves no link.");
        }
    }

    [TestCase(null)]
    [TestCase("http://homeos.example:5288")]
    [TestCase("https://127.0.0.1:5288")]
    public async Task AccountLinkingRequiresALoopbackDashboardOrigin(string? origin)
    {
        // Arrange
        await using var app = new HomeAssistantHost(new FakeHomeAssistant());
        using HttpClient client = app.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, Account);
        if (origin is not null) request.Headers.TryAddWithoutValidation("Origin", origin);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Only a loopback dashboard can start sign-in.");
    }

    [Test]
    public async Task AccountLinkingAcceptsLocalhost()
    {
        // Arrange
        await using var app = new HomeAssistantHost(new FakeHomeAssistant());
        using HttpClient client = app.CreateClient();

        // Act
        string location = await BeginAsync(client, "http://localhost:5288");

        // Assert
        Assert.That(location, Does.Contain("client_id=http%3A%2F%2Flocalhost%3A5288%2F"), "localhost is a loopback dashboard origin.");
    }

    [Test]
    public async Task AccountLinkingIsUnavailableWithoutAConfiguredServer()
    {
        // Arrange
        await using var app = new HomeAssistantHost(new FakeHomeAssistant(), server: "");
        using HttpClient client = app.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, Account);
        request.Headers.Add("Origin", "http://127.0.0.1:5288");

        // Act
        using HttpResponseMessage begin = await client.SendAsync(request);
        using HttpResponseMessage callback = await client.GetAsync(new Uri("/api/v1/devices/account/callback?code=a&state=b", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(begin.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Sign-in needs a configured server.");
            Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "A callback without a server fails.");
        }
    }

    [Test]
    public async Task AccountLinkRejectsAChangedServer()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        var keys = new EphemeralDataProtectionProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            await using (var first = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage callback = await client.GetAsync(Callback(await BeginAsync(client)));
            }

            // Act
            await using var moved = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys,
                server: "http://other.test:8123");
            using HttpClient after = moved.CreateClient();
            await AwaitStatusAsync(after, "stale");

            // Assert
            Assert.That(fake.Requests, Has.None.Contains("other.test"), "A refresh token is never sent to a different server.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task SavedTokensAreEncryptedAndSurviveRestart()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        var keys = new EphemeralDataProtectionProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            await using (var first = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage linked = await LinkTokenAsync(client);
            }

            // Act
            string stored = ReadSections(database);
            var reading = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var resume = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            fake.PauseStates = async token =>
            {
                reading.TrySetResult();
                await resume.Task.WaitAsync(token);
            };
            await using var second = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys);
            using HttpClient restarted = second.CreateClient();
            await reading.Task.WaitAsync(TimeSpan.FromSeconds(5));
            JsonElement waiting;
            try { waiting = await ReadAsync(restarted); }
            finally { resume.TrySetResult(); }
            JsonElement snapshot = await AwaitStatusAsync(restarted, "updated");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(stored, Does.Contain("ha.test").And.Not.Contain(HomeAssistantFixtures.LongLivedToken),
                    "The server origin is saved and the token is stored only in protected form.");
                Assert.That(waiting.GetProperty("status").GetString(), Is.EqualTo("connecting"),
                    "A pending first refresh should not make the saved link appear disconnected.");
                Assert.That(waiting.GetProperty("connectionMethod").GetString(), Is.EqualTo("token"),
                    "The saved connection method should appear before the provider answers.");
                Assert.That(Entities(snapshot), Is.EqualTo(ExpectedShown), "The saved link should work after restart.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task DeviceIdentifiersSurviveARestartAndDifferBetweenHouseholds()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        var keys = new EphemeralDataProtectionProvider();
        string household = Guid.NewGuid().ToString();

        async Task<string> LinkedIdAsync(string database, string owner)
        {
            await using var host = new HomeAssistantHost(fake, profile: "Local", database: Path.Combine(folder.FullName, database),
                household: owner, keys: keys);
            using HttpClient client = host.CreateClient();
            using HttpResponseMessage linked = await LinkTokenAsync(client);
            return IdOf(await AwaitStatusAsync(client, "updated"), "Porch light");
        }

        try
        {
            // Act
            string first = await LinkedIdAsync("home.db", household);
            string restarted = await LinkedIdAsync("home.db", household);
            string neighbour = await LinkedIdAsync("other.db", Guid.NewGuid().ToString());

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(restarted, Is.EqualTo(first), "A restart must not orphan saved favorites.");
                Assert.That(neighbour, Is.Not.EqualTo(first), "Another household must not get the same identifier.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task LostKeysAskForTheLinkAgainWithoutLoggingSecrets()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        var logs = new RecordedLogs();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            await using (var first = new HomeAssistantHost(fake, profile: "Local", database: database, household: household,
                keys: new EphemeralDataProtectionProvider()))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage linked = await LinkTokenAsync(client);
            }
            int reads = fake.Requests.Count;

            // Act
            await using var second = new HomeAssistantHost(fake, profile: "Local", database: database, household: household,
                keys: new EphemeralDataProtectionProvider(), logs: logs);
            using HttpClient restarted = second.CreateClient();
            JsonElement snapshot = await AwaitStatusAsync(restarted, "relink");
            int readsWhileUnreadable = fake.Requests.Count;
            using HttpResponseMessage relinked = await LinkTokenAsync(restarted);
            JsonElement recovered = await AwaitStatusAsync(restarted, "updated");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(readsWhileUnreadable, Is.EqualTo(reads), "An undecryptable token is never sent.");
                Assert.That(logs.Lines, Has.Some.Contains("could not be decrypted"), "The lost key should be diagnosed.");
                Assert.That(string.Join('\n', logs.Lines), Does.Not.Contain("CfDJ8").And.Not.Contain("ha.test"),
                    "The diagnostic must not include ciphertext or the server address.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task CloudHasNoDeviceRoutes()
    {
        // Arrange
        await using var app = new HomeAssistantHost(new FakeHomeAssistant(), profile: "Cloud");
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(Devices);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "The stateless Cloud profile has no device link.");
    }

    internal static string ReadSections(string database)
    {
        using var connection = new SqliteConnection($"Data Source={database};Mode=ReadOnly;Pooling=False");
        connection.Open();
        using SqliteCommand command = connection.CreateCommand();
        command.CommandText = "SELECT group_concat(Payload, ' ') FROM Sections";
        return command.ExecuteScalar() as string ?? "";
    }
}
