using HomeOS.Api;
using System.Net;
using System.Net.Http.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class GroceryApiTests
{
    private static readonly Uri Path = new("/api/v1/household/groceries", UriKind.Relative);

    [Test]
    public async Task VersionedGroceryWritesPreserveStagedItemsAndRejectStaleScreens()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-groceries-");
        string source = System.IO.Path.Combine(folder.FullName, "legacy.json");
        string database = System.IO.Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        await File.WriteAllTextAsync(source, """
            {"rev":1,"items":[{"name":"Milk","done":false}],"recipes":[],"meals":{},"events":[]}
            """);
        try
        {
            HouseholdSections.Stage(source, database, household);
            await using IsolatedHost host = new("Local", database, household.ToString());
            using HttpClient first = host.CreateClient();
            using HttpClient second = host.CreateClient();
            using HttpResponseMessage initial = await first.GetAsync(Path);
            string original = await initial.Content.ReadAsStringAsync();
            string revision = initial.Headers.ETag?.Tag ?? "";

            // Act
            using HttpResponseMessage changed = await Write(first, revision, new[] { new { name = "Milk", done = true }, new { name = "Eggs", done = false } });
            using HttpResponseMessage stale = await Write(second, revision, new[] { new { name = "Bread", done = false } });
            using HttpResponseMessage latest = await second.GetAsync(Path);
            string items = await latest.Content.ReadAsStringAsync();

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(original, Does.Contain("Milk"), "The original staged item should appear without conversion loss.");
                Assert.That(changed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A current list revision should be editable.");
                Assert.That(latest.Headers.ETag?.Tag, Is.Not.Null.And.Not.EqualTo(revision), "Saving must advance the version.");
                Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionFailed), "A stale browser must not overwrite a newer list.");
                Assert.That(items, Does.Contain("\"done\":true").And.Contain("Eggs").And.Not.Contain("Bread"), "The latest successful list should remain persisted.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task RefusesUnversionedAndDuplicateGroceryWrites()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Path);
        string revision = initial.Headers.ETag?.Tag ?? "";
        var duplicate = new[] { new { name = "Milk", done = false }, new { name = "milk", done = false } };

        // Act
        using HttpResponseMessage unversioned = await client.PutAsJsonAsync(Path, duplicate);
        using HttpResponseMessage invalid = await Write(client, revision, duplicate);
        string current = await client.GetStringAsync(Path);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(unversioned.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionRequired), "Saving requires the version the household saw.");
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Duplicate item names must be rejected.");
            Assert.That(current, Is.EqualTo("[]"), "Rejected writes must leave the groceries unchanged.");
        }
    }

    private static async Task<HttpResponseMessage> Write<TItems>(HttpClient client, string revision, TItems items)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, Path) { Content = JsonContent.Create(items) };
        request.Headers.TryAddWithoutValidation("If-Match", revision);
        return await client.SendAsync(request);
    }
}
