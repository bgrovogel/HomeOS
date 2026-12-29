using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantAddressTests
{
    private static readonly Uri Account = new("/api/v1/devices/account", UriKind.Relative);
    private const string Address = "https://integration.test:8123";

    [Test]
    public async Task SettingsCanLinkAndRefreshAnAccountWithoutHostConfiguration()
    {
        // Arrange
        var keys = new EphemeralDataProtectionProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-address-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        var fake = new FakeHomeAssistant();

        try
        {
            // Act
            using HttpResponseMessage callback = await LinkAsync(database, household, keys, fake);
            await using var restarted = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys, server: "");
            using HttpClient client = restarted.CreateClient();
            JsonElement snapshot = await HomeAssistantApiTests.AwaitStatusAsync(client, "updated");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(callback.Headers.Location?.OriginalString, Is.EqualTo("/?ha=linked#settings"), "An address from Settings should finish the OAuth flow.");
                Assert.That(snapshot.GetProperty("entities").GetArrayLength(), Is.GreaterThan(0), "The saved link should restore its device states.");
                Assert.That(snapshot.GetRawText(), Does.Not.Contain(Address), "Device status should not expose the provider origin.");
                Assert.That(fake.TokenForms, Has.Some.StartWith("grant_type=refresh_token"), "Restart should refresh the saved token.");
                Assert.That(fake.Requests, Has.All.Contains(Address), "Account requests should stay with the server entered in Settings.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [Test]
    public async Task ChangingTheStoredOriginCannotMoveARefreshToken()
    {
        // Arrange
        var keys = new EphemeralDataProtectionProvider();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-address-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        var original = new FakeHomeAssistant();
        const string other = "https://other-integration.test:8123";

        try
        {
            using HttpResponseMessage callback = await LinkAsync(database, household, keys, original);
            await using (var writer = new HomeAssistantHost(original, profile: "Local", database: database, household: household, keys: keys, server: ""))
            {
                HomeAssistantLinkStore store = writer.Factory.Services.GetRequiredService<HomeAssistantLinkStore>();
                HomeAssistantLink link = store.Read()!;
                store.Save(link with { Url = other });
            }

            // Act
            var fake = new FakeHomeAssistant();
            await using var restarted = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys, server: "");
            using HttpClient client = restarted.CreateClient();
            JsonElement snapshot = await HomeAssistantApiTests.AwaitStatusAsync(client, "relink");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(snapshot.GetProperty("entities").GetArrayLength(), Is.Zero, "A credential for a different origin must not populate the devices view.");
                Assert.That(fake.Requests, Is.Empty, "The protected refresh token must remain bound to the originally selected server.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    [TestCase("http://integration.test:8123")]
    [TestCase("http://192.168.50.10:8123")]
    [TestCase("https://synthetic:secret@integration.test:8123")]
    public async Task SettingsRejectsAnUnsuitableAddressWithoutContactingHomeAssistant(string address)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake, server: "");
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await StartAsync(client, address);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The address should fail validation before sign-in.");
            Assert.That(fake.Requests, Is.Empty, "Rejected settings should make no provider request.");
        }
    }

    private static async Task<HttpResponseMessage> LinkAsync(string database, string household, IDataProtectionProvider keys, FakeHomeAssistant fake)
    {
        await using var app = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys, server: "");
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage start = await StartAsync(client, Address + "/ignored");
        Assert.That(start.StatusCode, Is.EqualTo(HttpStatusCode.OK), "A trusted target can be entered in Settings.");
        string target = (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("location").GetString()!;
        Assert.That(target, Does.StartWith(Address + "/auth/authorize?"), "The account redirect should use the validated origin.");
        return await client.GetAsync(HomeAssistantApiTests.Callback(target));
    }

    private static async Task<HttpResponseMessage> StartAsync(HttpClient client, string address)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Account);
        request.Headers.Add("Origin", "http://127.0.0.1:5288");
        request.Content = JsonContent.Create(new { url = address });
        return await client.SendAsync(request);
    }
}
