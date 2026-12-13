using HomeOS.Api;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ChoreApiTests
{
    [TestCase("", "Family", 5, "2028-02-29", "daily")]
    [TestCase("Dishes", "Unknown", 5, "2028-02-29", "daily")]
    [TestCase("Dishes", "Family", 0, "2028-02-29", "daily")]
    [TestCase("Dishes", "Family", 5, null, "daily")]
    [TestCase("Dishes", "Family", 5, "2028-02-29", "monthly")]
    public async Task InvalidChoreDraftsDoNotChangeTheLibrary(string name, string person, int points, string? start, string repeat)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri path = new("/api/v1/household/chores", UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(path, new { name, person, points, start, repeat });
        string library = await client.GetStringAsync(path);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The API must reject an invalid chore draft.");
            Assert.That(library, Is.EqualTo("[]"), "Invalid drafts must leave the chore library unchanged.");
        }
    }

    [Test]
    public async Task EditingAndRemovingAChoreKeepsEarnedPoints()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri library = new("/api/v1/household/chores", UriKind.Relative);
        using HttpResponseMessage created = await client.PostAsJsonAsync(library,
            new { name = "Dishes", person = "Alex", points = 5, start = "2028-02-29", repeat = "daily" });
        // Prerequisite before accessing the created chore location.
        Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created), "The household should be able to create a chore.");
        Uri location = created.Headers.Location!;
        using HttpResponseMessage completed = await client.PostAsJsonAsync(
            new Uri(location.OriginalString + "/complete", UriKind.Relative), new { day = "2028-02-29" });

        // Act
        using HttpResponseMessage changed = await client.PutAsJsonAsync(location,
            new { name = "Kitchen", person = "Sam", points = 9, start = "2028-02-29", repeat = "weekly" });
        string before = await client.GetStringAsync(library);
        string details = await client.GetStringAsync(location);
        using HttpResponseMessage removed = await client.DeleteAsync(location);
        using HttpResponseMessage repeat = await client.PutAsJsonAsync(location,
            new { name = "Kitchen", person = "Sam", points = 9, start = "2028-02-29", repeat = "weekly" });
        string after = await client.GetStringAsync(library);
        using HttpResponseMessage missing = await client.GetAsync(location);
        HostingProfile profile = host.Services.GetRequiredService<HostingProfile>();
        using var connection = new Microsoft.Data.Sqlite.SqliteConnection(profile.Connection);
        connection.Open();
        var sections = new HouseholdSections(connection, profile.Household);
        using var ledger = JsonDocument.Parse(sections.Read("ledger")?.Payload ?? "[]");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(completed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The original chore must be completed first.");
            Assert.That(changed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Editing should update the same chore.");
            Assert.That(details, Does.Contain("Kitchen"), "The original ID should still load the edited chore.");
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "The removed schedule must disappear by ID.");
            Assert.That(before, Does.Contain("Kitchen").And.Contain("Sam").And.Contain("weekly"), "The library must reflect the updated schedule.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The household should be able to delete a chore.");
            Assert.That(repeat.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Editing a deleted chore must not recreate it.");
            Assert.That(after, Is.EqualTo("[]"), "Removing a chore should clear its future schedule.");
            Assert.That(ledger.RootElement.EnumerateArray().Select(entry => entry.GetProperty("points").GetInt32()),
                Is.EqualTo(new List<int> { 5 }), "Completion history must keep the original points.");
            Assert.That(ledger.RootElement.EnumerateArray().Select(entry => entry.GetProperty("person").GetString()),
                Is.EqualTo(new List<string> { "Alex" }), "Changing the schedule must preserve the original points recipient.");
        }
    }

    [Test]
    public async Task ReturnsDueChoresAndCompletionForTheSelectedOwner()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-chores-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        string[] expected = ["dishes", "plants"];
        string[] sharedView = ["dishes", "plants", "recycling"];
        string snapshot = """
            {"rev":1,"items":[],"recipes":[],"meals":{},"events":[],"people":["Sky","Robin"],
             "chores":[{"id":"dishes","name":"Dishes","person":"Sky","points":5,"start":"2028-02-22","repeat":"weekly"},
                       {"id":"plants","name":"Water plants","person":"Family","points":3,"start":"2028-02-25","repeat":"daily"},
                       {"id":"recycling","name":"Recycling","person":"Robin","points":2,"start":"2028-02-29","repeat":"once"},
                       {"id":"future","name":"Future chore","person":"Sky","points":2,"start":"2028-03-01","repeat":"daily"}],
             "ledger":[{"id":"earned","job":"dishes","name":"Dishes","person":"Sky","day":"2028-02-29","points":5},{"id":"earlier","job":"plants","day":"2028-02-28","points":3},{"id":"redeemed","day":"2028-02-29","points":-3}]}
            """;
        await File.WriteAllTextAsync(source, snapshot);
        HouseholdSections.Stage(source, database, household);

        try
        {
            await using IsolatedHost host = new("Local", database, household.ToString());
            using HttpClient client = host.CreateClient();

            // Act
            using JsonDocument? agenda = await client.GetFromJsonAsync<JsonDocument>(
                new Uri("/api/v1/household/chores/agenda?day=2028-02-29&owner=Sky", UriKind.Relative));
            JsonElement[] due = agenda!.RootElement.EnumerateArray().ToArray();
            using JsonDocument? everyone = await client.GetFromJsonAsync<JsonDocument>(
                new Uri("/api/v1/household/chores/agenda?day=2028-02-29", UriKind.Relative));

            // Assert
            // Prerequisite before indexing the expected two chores.
            Assert.That(due.Select(item => item.GetProperty("id").GetString()), Is.EqualTo(expected),
                "The selected profile should see its due chores and shared Family chores.");
            using (Assert.EnterMultipleScope())
            {
                Assert.That(everyone!.RootElement.EnumerateArray().Select(item => item.GetProperty("id").GetString()),
                    Is.EqualTo(sharedView), "Everyone should see other owners and due one-time chores.");
                Assert.That(due[0].GetProperty("completed").GetBoolean(), Is.True, "A matching ledger entry should mark this occurrence complete.");
                Assert.That(due[1].GetProperty("completed").GetBoolean(), Is.False, "An unclaimed Family chore should remain open.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task CompletingTheSameChoreTwiceAwardsPointsOnce()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-chore-complete-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        await File.WriteAllTextAsync(source, """
            {"rev":1,"items":[],"recipes":[],"meals":{},"events":[],"people":["Sky"],
             "chores":[{"id":"dishes","name":"Dishes","person":"Sky","points":5,"start":"2020-01-01","repeat":"daily"}]}
            """);
        HouseholdSections.Stage(source, database, household);

        try
        {
            await using IsolatedHost host = new("Local", database, household.ToString());
            using HttpClient client = host.CreateClient();
            Uri completion = new("/api/v1/household/chores/dishes/complete", UriKind.Relative);

            // Act
            HttpResponseMessage[] responses = await Task.WhenAll(
                client.PostAsJsonAsync(completion, new { day = "2020-01-01" }),
                client.PostAsJsonAsync(completion, new { day = "2020-01-01" }));
            using HttpResponseMessage first = responses[0];
            using HttpResponseMessage second = responses[1];
            using HttpResponseMessage future = await client.PostAsJsonAsync(completion, new { day = "9999-01-01" });
            using var connection = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={database};Pooling=False");
            connection.Open();
            var sections = new HouseholdSections(connection, household);
            using var ledger = JsonDocument.Parse(sections.Read("ledger")?.Payload ?? "[]");
            JsonElement[] entries = ledger.RootElement.EnumerateArray().ToArray();

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(responses.Select(response => response.StatusCode), Is.All.EqualTo(HttpStatusCode.NoContent), "Completion should be idempotent for the same chore and day.");
                Assert.That(future.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A future occurrence cannot be completed early.");
                Assert.That(entries.Select(entry => entry.GetProperty("points").GetInt32()), Is.EqualTo(new List<int> { 5 }), "Only one points entry should be written.");
                Assert.That(entries.Select(entry => entry.GetProperty("person").GetString()), Is.EqualTo(new List<string> { "Sky" }), "The assignment determines who receives the points.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [TestCase(false, HttpStatusCode.NoContent, 0)]
    [TestCase(true, HttpStatusCode.Conflict, 2)]
    public async Task UndoKeepsPointsAlreadySpentOnRewards(bool spent, HttpStatusCode expected, int entriesLeft)
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-undo-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        const string earned = """{"id":"earned","job":"dishes","name":"Dishes","person":"Sky","day":"2020-01-01","points":5}""";
        const string reward = """{"id":"reward","name":"Movie","person":"Sky","day":"2020-01-01","points":-4}""";
        string ledger = spent ? $"{earned},{reward}" : earned;
        await File.WriteAllTextAsync(source, $$"""
            {"rev":1,"items":[],"recipes":[],"meals":{},"events":[],"people":["Sky"],"ledger":[{{ledger}}]}
            """);
        HouseholdSections.Stage(source, database, household);

        try
        {
            await using IsolatedHost host = new("Local", database, household.ToString());
            using HttpClient client = host.CreateClient();
            Uri path = new("/api/v1/household/chores/dishes/complete?day=2020-01-01", UriKind.Relative);

            // Act
            using HttpResponseMessage response = await client.DeleteAsync(path);
            using HttpResponseMessage duplicate = await client.DeleteAsync(path);
            using HttpResponseMessage invalid = await client.DeleteAsync(new Uri("/api/v1/household/chores/dishes/complete?day=invalid", UriKind.Relative));
            using var connection = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={database};Pooling=False");
            connection.Open();
            var sections = new HouseholdSections(connection, household);
            using var after = JsonDocument.Parse(sections.Read("ledger")!.Payload);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(response.StatusCode, Is.EqualTo(expected), "Undo must respect points already redeemed.");
                Assert.That(duplicate.StatusCode, Is.EqualTo(expected), "Repeating an undo must keep the same state.");
                Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Undo requires a valid local date.");
                Assert.That(after.RootElement.GetArrayLength(), Is.EqualTo(entriesLeft), "A rejected undo must preserve the completion and the reward.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task InvalidChoreDayReturnsProblemDetails()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(
            new Uri("/api/v1/household/chores/agenda?day=2028-02-30", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Invalid local dates should be rejected.");
            Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("application/problem+json"), "The client should receive Problem Details.");
        }
    }
}
