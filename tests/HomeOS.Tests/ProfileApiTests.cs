using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ProfileApiTests
{
    private static readonly Uri Profiles = new("/api/v1/household/profiles", UriKind.Relative);
    private static readonly Uri Capabilities = new("/api/v1/capabilities", UriKind.Relative);

    [Test]
    public async Task CreatesProfileWithStableIdentityAndMakesItAvailableToCalendar()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-profile-");
        string database = Path.Combine(folder.FullName, "profiles.db");
        string household = Guid.NewGuid().ToString();

        try
        {
            // Act
            string id;
            await using (IsolatedHost first = new("Local", database, household))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage created = await client.PostAsJsonAsync(Profiles, new { name = "Taylor" });
                Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created), "A valid profile should be created through the household API.");
                using JsonDocument? body = await created.Content.ReadFromJsonAsync<JsonDocument>();
                id = body!.RootElement.GetProperty("id").GetString()!;
            }

            await using IsolatedHost reopened = new("Local", database, household);
            await using IsolatedHost outsider = new("Local", database, Guid.NewGuid().ToString());
            using HttpClient reader = reopened.CreateClient();
            using HttpClient otherHousehold = outsider.CreateClient();
            using JsonDocument? members = await reader.GetFromJsonAsync<JsonDocument>(Profiles);
            using JsonDocument? capabilities = await reader.GetFromJsonAsync<JsonDocument>(Capabilities);
            string otherProfiles = await otherHousehold.GetStringAsync(Profiles);
            JsonElement taylor = members!.RootElement.EnumerateArray().Single(profile => profile.GetProperty("name").GetString() == "Taylor");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(taylor.GetProperty("id").GetString(), Is.EqualTo(id).And.Not.Empty, "The profile identifier must survive restarting the API.");
                Assert.That(capabilities!.RootElement.GetProperty("owners").ToString(), Does.Contain("Taylor"), "The calendar must offer the newly created person.");
                Assert.That(otherProfiles, Does.Not.Contain("Taylor"), "Another household must not see the profile in the same database.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [TestCase("sam", HttpStatusCode.Conflict)]
    [TestCase("family", HttpStatusCode.BadRequest)]
    [TestCase("Everyone", HttpStatusCode.BadRequest)]
    [TestCase("", HttpStatusCode.BadRequest)]
    [TestCase("A name longer than the supported thirty-five characters", HttpStatusCode.BadRequest)]
    public async Task RejectsDuplicateAndReservedNames(string name, HttpStatusCode expected)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(Profiles, new { name });

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(expected), "Invalid and duplicate names must leave the profile catalog unchanged.");
    }

    [Test]
    public async Task CloudCapabilitiesDoNotExposeTheHouseholdDirectory()
    {
        // Arrange
        await using IsolatedHost host = new("Cloud");
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(Profiles);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "A stateless Cloud host must not expose household profiles.");
    }
}
