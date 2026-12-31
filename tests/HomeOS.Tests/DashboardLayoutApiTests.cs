using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class DashboardLayoutApiTests
{
    private static readonly Uri DirectoryRoute = new("/api/v1/household/layouts", UriKind.Relative);
    private static readonly Uri Family = Layout("family");
    private static readonly Uri Profiles = new("/api/v1/household/profiles", UriKind.Relative);

    private static Uri Layout(string id) => new($"/api/v1/household/layouts/{id}", UriKind.Relative);

    private static readonly string[] Originals = ["Import preview", "Calendar", "Chores today", "Reward points", "Groceries left", "Tonight's dinner", "Device states", "Device favorites", "House & weather", "Cameras"];

    private static object Example(string name, string revision = "") =>
        new
        {
            revision,
            boards = new[] { new { id = 0, name, spacing = "comfortable", tiles = Originals
                .Select(type => new { type, copy = 0, visible = true, width = "full", height = "auto", style = new { heading = "Our week" } }) } }
        };

    [Test]
    public async Task TwoHouseholdsUsingOneDatabaseHaveDifferentDisplayScopesAndIndependentLayouts()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-layout-");
        string database = Path.Combine(folder.FullName, "synthetic.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            await using IsolatedHost first = new("Local", database, household);
            await using IsolatedHost other = new("Local", database, Guid.NewGuid().ToString());
            using HttpClient sender = first.CreateClient();
            using HttpClient neighbor = other.CreateClient();

            // Act
            using HttpResponseMessage firstWrite = await sender.PutAsJsonAsync(Family, Example("Hallway"));
            using HttpResponseMessage secondWrite = await neighbor.PutAsJsonAsync(Family, Example("Dining room"));
            string firstRead = await sender.GetStringAsync(Family);
            string secondRead = await neighbor.GetStringAsync(Family);
            using JsonDocument? firstScope = await sender.GetFromJsonAsync<JsonDocument>(DirectoryRoute);
            using JsonDocument? secondScope = await neighbor.GetFromJsonAsync<JsonDocument>(DirectoryRoute);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(firstWrite.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The first household can save its first shared library.");
                Assert.That(secondWrite.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Each household starts with an empty Family slot.");
                Assert.That(firstRead, Does.Contain("Hallway").And.Not.Contain("Dining room"), "A neighboring layout must not be returned.");
                Assert.That(secondRead, Does.Contain("Dining room").And.Not.Contain("Hallway"), "Another household cannot replace the first layout.");
                Assert.That(firstScope!.RootElement.GetProperty("screen").GetString(), Is.Not.EqualTo(secondScope!.RootElement.GetProperty("screen").GetString()), "Local storage keys are bound to the installation and display.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task StaleEditsReturnConflictWithoutReplacingTheLatestRevision()
    {
        // Arrange
        await using IsolatedHost app = new();
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage first = await client.PutAsJsonAsync(Family, Example("Kitchen"));
        using JsonDocument? saved = await first.Content.ReadFromJsonAsync<JsonDocument>();
        string version = saved!.RootElement.GetProperty("revision").GetString()!;
        using HttpResponseMessage next = await client.PutAsJsonAsync(Family, Example("Study", version));

        // Act
        using HttpResponseMessage stale = await client.PutAsJsonAsync(Family, Example("Older copy", version));
        using HttpResponseMessage read = await client.GetAsync(Family);
        string visible = await read.Content.ReadAsStringAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(next.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The current revision permits an edit.");
            Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "Stale layouts require explicit reconciliation.");
            Assert.That(read.Headers.CacheControl?.NoStore, Is.True, "Shared headings must never be cached.");
            Assert.That(visible, Does.Contain("Study").And.Not.Contain("Older copy"), "The more recent edit must remain saved.");
        }
    }

    [Test]
    public async Task CopiesCannotCrowdOutTheOriginalWidgets()
    {
        // Arrange
        await using IsolatedHost app = new();
        using HttpClient client = app.CreateClient();
        var tiles = Enumerable.Range(0, 24).Select(copy => new { type = "Calendar", copy, visible = true, width = "full", height = "auto", style = new { } });
        var write = new { revision = "", boards = new[] { new { id = 0, name = "Demo", spacing = "comfortable", tiles } } };

        // Act
        using HttpResponseMessage refused = await client.PutAsJsonAsync(Family, write);

        // Assert
        Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Every accepted layout must fit on a subscribing display.");
    }

    [Test]
    public async Task RejectsPrivateWidgetStateAndUnknownProfiles()
    {
        // Arrange
        await using IsolatedHost app = new();
        using HttpClient client = app.CreateClient();
        var tile = new { type = "Cameras", copy = 0, visible = true, width = "full", height = "auto", style = new { }, preferences = new { authorization = "synthetic" } };
        var write = new { revision = "", boards = new[] { new { id = 1, name = "Example", spacing = "comfortable", tiles = new[] { tile } } } };

        // Act
        using HttpResponseMessage refused = await client.PutAsJsonAsync(Family, write);
        using HttpResponseMessage missing = await client.PutAsJsonAsync(Layout("absent"), Example("Unknown"));
        using JsonDocument? saved = await client.GetFromJsonAsync<JsonDocument>(Family);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Private preferences cannot be written as shared layout fields.");
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Only existing profiles may receive layouts.");
            Assert.That(saved!.RootElement.GetProperty("revision").GetString(), Is.Empty, "Rejected writes must not create a snapshot.");
        }
    }

    [Test]
    public async Task StableProfileIdSurvivesRenameAndCannotBeReadAfterDeletion()
    {
        // Arrange
        await using IsolatedHost app = new();
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(Profiles, new { name = "Morgan" });
        using JsonDocument? member = await created.Content.ReadFromJsonAsync<JsonDocument>();
        string id = member!.RootElement.GetProperty("id").GetString()!;
        Uri target = Layout(id);
        Uri person = new($"{Profiles}/{id}", UriKind.Relative);
        using HttpResponseMessage write = await client.PutAsJsonAsync(target, Example("Before rename"));

        // Act
        using HttpResponseMessage renamed = await client.PutAsJsonAsync(person, new { name = "River" });
        string result = await client.GetStringAsync(target);
        using HttpResponseMessage deleted = await client.DeleteAsync(person);
        using HttpResponseMessage unavailable = await client.GetAsync(target);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(write.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The new profile can opt into shared layouts.");
            Assert.That(renamed.IsSuccessStatusCode, Is.True, "The layout must not lock the profile name.");
            Assert.That(result, Does.Contain("Before rename"), "A rename keeps the layout.");
            Assert.That(deleted.IsSuccessStatusCode, Is.True, "A profile with layouts can be removed.");
            Assert.That(unavailable.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Deleted profiles have no shared layout.");
        }
    }
}
