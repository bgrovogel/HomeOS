using HomeOS.Api;
using Microsoft.Extensions.Configuration;
using System.Net;
using System.Net.Http.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class PairingCommandTests
{
    private const string Household = "44444444-4444-4444-4444-444444444444";
    private string root = "";

    [SetUp]
    public void CreateFolder() => root = Directory.CreateTempSubdirectory("homeos-command-").FullName;

    [TearDown]
    public void DeleteFolder()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(root, true);
    }

    private string Ring => Path.Combine(root, "keys");

    private string Database => Path.Combine(root, "data", "homeos.db");

    private IsolatedHost Hub()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Database)!);
        return new("Local", Database, Household, keyRing: Ring) { Paired = false };
    }

    private static string Code(StringWriter output) => output.ToString().Split('\n')[0].Trim();

    private IConfiguration Settings(string profile = "Local", string household = Household, string? ring = null) => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["HomeOS:Profile"] = profile,
            ["HomeOS:Database"] = Database,
            ["HomeOS:Household"] = household,
            ["HomeOS:KeyRing"] = ring ?? Ring
        }).Build();

    private static async Task<HttpStatusCode> Pair(HttpClient client, string code)
    {
        using HttpRequestMessage request = new(HttpMethod.Post, new Uri("/api/v1/pairing", UriKind.Relative))
        {
            Content = JsonContent.Create(new { code, name = "Phone" })
        };
        request.Headers.Add("Origin", "http://localhost");
        using HttpResponseMessage response = await client.SendAsync(request);
        return response.StatusCode;
    }

    [Test]
    public async Task ANewCodeFromTheCommandLinePairsWithTheRunningHub()
    {
        // Arrange
        await using IsolatedHost app = Hub();
        using HttpClient client = app.CreateClient();
        using StringWriter output = new();

        // Act
        int exit = PairingCommands.Run("new-pairing-code", Settings(), output);
        HttpStatusCode paired = await Pair(client, Code(output));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(exit, Is.Zero, "The command should succeed.");
            Assert.That(paired, Is.EqualTo(HttpStatusCode.NoContent), "The printed code should pair a browser.");
        }
    }

    [Test]
    public async Task RemovingAllDevicesRefusesThemOnTheirNextRequest()
    {
        // Arrange
        await using IsolatedHost app = Hub();
        using HttpClient client = app.CreateClient();
        using StringWriter output = new();
        PairingCommands.Run("new-pairing-code", Settings(), output);
        await Pair(client, Code(output));

        // Act
        int exit = PairingCommands.Run("remove-all-devices", Settings(), TextWriter.Null);
        using HttpResponseMessage response = await client.GetAsync(new Uri("/api/v1/capabilities", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(exit, Is.Zero, "The command should succeed.");
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized), "A removed device must be refused.");
        }
    }

    [Test]
    public async Task RemovingAllDevicesCancelsAnOutstandingCode()
    {
        // Arrange
        await using IsolatedHost app = Hub();
        using HttpClient client = app.CreateClient();
        using StringWriter output = new();
        PairingCommands.Run("new-pairing-code", Settings(), output);

        // Act
        PairingCommands.Run("remove-all-devices", Settings(), TextWriter.Null);

        // Assert
        Assert.That(await Pair(client, Code(output)), Is.EqualTo(HttpStatusCode.Unauthorized),
            "An earlier code must not survive removing everyone.");
    }

    [TestCase("55555555-5555-5555-5555-555555555555", "keys")]
    [TestCase(Household, "other-keys")]
    public async Task MismatchedSettingsAreReportedInsteadOfClaimingSuccess(string household, string folder)
    {
        // Arrange
        await using IsolatedHost app = Hub();
        using HttpClient client = app.CreateClient();
        using StringWriter first = new();
        PairingCommands.Run("new-pairing-code", Settings(), first);
        await Pair(client, Code(first));
        using StringWriter output = new();

        // Act
        int exit = PairingCommands.Run("remove-all-devices", Settings(household: household, ring: Path.Combine(root, folder)), output);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(exit, Is.Not.Zero, "Nothing was removed, so the command must not succeed.");
            Assert.That(output.ToString(), Does.Contain(folder).And.Contain(household), "The message should show where it looked.");
        }
    }

    [TestCase("Development")]
    [TestCase("Cloud")]
    public void TheCommandsAreRefusedForProfilesWithoutPairing(string profile)
    {
        // Arrange
        using StringWriter output = new();

        // Act
        int exit = PairingCommands.Run("new-pairing-code", Settings(profile), output);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(exit, Is.Not.Zero, "The command should fail.");
            Assert.That(output.ToString(), Does.Contain("Local or Hybrid"), "The message should say what is needed.");
        }
    }
}
