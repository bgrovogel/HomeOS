using System.Net.Http.Json;
using Microsoft.Data.Sqlite;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CommandDeviceSafetyTests
{
    [Test]
    public async Task ADeviceCommandSendsNothingToALinkedHomeAssistant()
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-command-safety-");
        await using var host = new HomeAssistantHost(fake, profile: "Local", database: Path.Combine(folder.FullName, "pilot.db"),
            household: Guid.NewGuid().ToString());
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage linked = await HomeAssistantApiTests.LinkTokenAsync(client);
        linked.EnsureSuccessStatusCode();
        await HomeAssistantApiTests.AwaitStatusAsync(client, "updated");

        // Act
        using HttpResponseMessage answer = await client.PostAsJsonAsync(new Uri("/api/v1/assistant/commands", UriKind.Relative),
            new { text = "unlock the front door", today = "2028-02-29" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(answer.IsSuccessStatusCode, Is.True, "The command should be answered.");
            Assert.That(fake.Requests.Where(request => !request.StartsWith("GET ", StringComparison.Ordinal)), Is.Empty,
                "Nothing but state reads may reach Home Assistant.");
        }
        SqliteConnection.ClearAllPools();
        folder.Delete(true);
    }
}
