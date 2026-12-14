using System.Net;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantGrantTests
{
    [TestCase(false)]
    [TestCase(true)]
    public async Task DisconnectInvalidatesPendingAndInFlightAccountGrants(bool inFlight)
    {
        // Arrange
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var fake = new FakeHomeAssistant
        {
            PauseAuthorizationCode = token =>
            {
                started.TrySetResult();
                return release.Task.WaitAsync(token);
            },
        };
        await using var app = new HomeAssistantHost(fake, HomeAssistantApiTests.Clock());
        using HttpClient client = app.CreateClient();
        Uri callbackPath = HomeAssistantApiTests.Callback(await HomeAssistantApiTests.BeginAsync(client));

        // Act
        Task<HttpResponseMessage>? pending = inFlight ? client.GetAsync(callbackPath) : null;
        if (inFlight) await started.Task.WaitAsync(TimeSpan.FromSeconds(5));
        using HttpResponseMessage disconnected = await client.DeleteAsync("/api/v1/devices/connection");
        release.TrySetResult();
        using HttpResponseMessage callback = await (pending ?? client.GetAsync(callbackPath));
        JsonElement snapshot = await HomeAssistantApiTests.ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(disconnected.IsSuccessStatusCode, Is.True, "The disconnect must complete while the exchange is pending.");
            Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "An older sign-in must fail after disconnect.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "An older grant cannot restore a removed link.");
        }
    }

    [TestCase("1e300")]
    [TestCase("86401")]
    [TestCase("-1")]
    [TestCase("\"soon\"")]
    [TestCase("null")]
    public async Task OutOfRangeLifetimeFailsTheCallbackInsteadOfCrashing(string lifetime)
    {
        // Arrange
        var fake = new FakeHomeAssistant { RawExpiresIn = lifetime };
        await using var app = new HomeAssistantHost(fake, HomeAssistantApiTests.Clock());
        using HttpClient client = app.CreateClient();
        string location = await HomeAssistantApiTests.BeginAsync(client);

        // Act
        using HttpResponseMessage callback = await client.GetAsync(HomeAssistantApiTests.Callback(location));
        JsonElement snapshot = await HomeAssistantApiTests.ReadAsync(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(callback.StatusCode, Is.EqualTo(HttpStatusCode.SeeOther), "A bad lifetime must redirect, not fail with a server error.");
            Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "A grant with an impossible lifetime is not trusted.");
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("disconnected"), "No link is saved from an untrusted grant.");
        }
    }

    [TestCase("1e300")]
    [TestCase("86401")]
    public async Task OutOfRangeLifetimeOnRefreshLeavesStartupWorkingAndStale(string lifetime)
    {
        // Arrange
        var keys = new EphemeralDataProtectionProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            await using (var first = new HomeAssistantHost(new FakeHomeAssistant(), profile: "Local", database: database, household: household, keys: keys))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage callback = await client.GetAsync(HomeAssistantApiTests.Callback(await HomeAssistantApiTests.BeginAsync(client)));
            }

            // Act
            await using var second = new HomeAssistantHost(new FakeHomeAssistant { RawExpiresIn = lifetime }, profile: "Local",
                database: database, household: household, keys: keys);
            using HttpClient restarted = second.CreateClient();
            JsonElement snapshot = await HomeAssistantApiTests.AwaitStatusAsync(restarted, "stale");

            // Assert
            Assert.That(snapshot.GetProperty("entities").GetArrayLength(), Is.Zero, "The host starts and reports a failed sync instead of crashing.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }
}
