using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using HomeOS.Api;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantHygieneTests
{
    private static readonly Uri Connection = new("/api/v1/devices/connection", UriKind.Relative);


    [Test]
    public async Task DisconnectLeavesNoTokenCiphertextInTheDatabaseFile()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-ha-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        try
        {
            await using var app = new HomeAssistantHost(new FakeHomeAssistant(), profile: "Local", database: database,
                household: Guid.NewGuid().ToString(), keys: new EphemeralDataProtectionProvider());
            using HttpClient client = app.CreateClient();
            using HttpResponseMessage linked = await client.PutAsJsonAsync(Connection,
                new { url = HomeAssistantFixtures.Server, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp = true });
            string ciphertext = JsonElement.Parse(HomeAssistantApiTests.ReadSections(database)).GetProperty("secret").GetString()!;

            // Act
            using HttpResponseMessage removed = await client.DeleteAsync(Connection);
            string file = Encoding.Latin1.GetString(await ReadSharedAsync(database));

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(removed.IsSuccessStatusCode, Is.True, "Disconnect should succeed.");
                Assert.That(ciphertext, Does.StartWith("CfDJ8"), "The saved secret should be protected data.");
                Assert.That(file, Does.Not.Contain(ciphertext[..12]), "Deleted ciphertext must not stay recoverable in free database pages.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task DisconnectClearsTheCachedAccessTokenAndRevokesTheRefreshToken()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, HomeAssistantApiTests.Clock());
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage callback = await client.GetAsync(HomeAssistantApiTests.Callback(await HomeAssistantApiTests.BeginAsync(client)));
        HomeAssistantAccount account = app.Factory.Services.GetRequiredService<HomeAssistantAccount>();
        bool cachedBefore = account.HoldsAccessToken;

        // Act
        using HttpResponseMessage removed = await client.DeleteAsync(Connection);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(cachedBefore, Is.True, "An account link keeps its access token in memory.");
            Assert.That(account.HoldsAccessToken, Is.False, "Disconnect must forget the cached access token.");
            Assert.That(fake.TokenForms.Last(), Does.Contain("action=revoke").And.Contain($"token={HomeAssistantFixtures.RefreshToken}"),
                "Disconnect asks the configured server to revoke the refresh token.");
            Assert.That((await HomeAssistantApiTests.ReadAsync(client)).GetProperty("status").GetString(), Is.EqualTo("disconnected"),
                "The link is removed.");
            Assert.That(removed.IsSuccessStatusCode, Is.True, "Disconnect should succeed.");
        }
    }

    [Test]
    public async Task DisconnectSucceedsWhenRevocationCannotReachHomeAssistant()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, HomeAssistantApiTests.Clock());
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage callback = await client.GetAsync(HomeAssistantApiTests.Callback(await HomeAssistantApiTests.BeginAsync(client)));
        fake.Unreachable = true;

        // Act
        using HttpResponseMessage removed = await client.DeleteAsync(Connection);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(removed.IsSuccessStatusCode, Is.True, "An offline Home Assistant must not block removing the local link.");
            Assert.That((await HomeAssistantApiTests.ReadAsync(client)).GetProperty("status").GetString(), Is.EqualTo("disconnected"),
                "The local link is gone even if revocation failed.");
        }
    }

    [Test]
    public async Task ManualTokenDisconnectSendsNothingToHomeAssistant()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage linked = await client.PutAsJsonAsync(Connection,
            new { url = HomeAssistantFixtures.Server, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp = true });
        int before = fake.Requests.Count;

        // Act
        using HttpResponseMessage removed = await client.DeleteAsync(Connection);

        // Assert
        Assert.That(fake.Requests, Has.Count.EqualTo(before), "A long-lived token has no refresh token to revoke, so nothing is sent.");
    }

    [Test]
    public async Task PendingSignInsAreCappedAtTheNewestSixteen()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, HomeAssistantApiTests.Clock());
        using HttpClient client = app.CreateClient();
        string oldest = await HomeAssistantApiTests.BeginAsync(client);
        for (int index = 0; index < 15; index++) await HomeAssistantApiTests.BeginAsync(client);
        string newest = await HomeAssistantApiTests.BeginAsync(client);

        // Act
        using HttpResponseMessage evicted = await client.GetAsync(HomeAssistantApiTests.Callback(oldest));
        using HttpResponseMessage kept = await client.GetAsync(HomeAssistantApiTests.Callback(newest));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(evicted.Headers.Location?.OriginalString, Is.EqualTo("/?ha=failed#settings"), "The oldest sign-in is evicted past 16.");
            Assert.That(kept.Headers.Location?.OriginalString, Is.EqualTo("/?ha=linked#settings"), "The newest sign-in still completes.");
        }
    }

    private static async Task<byte[]> ReadSharedAsync(string path)
    {
        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var copy = new MemoryStream();
        await stream.CopyToAsync(copy);
        return copy.ToArray();
    }
}
