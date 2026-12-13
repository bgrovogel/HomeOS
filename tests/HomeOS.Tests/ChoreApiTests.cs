using HomeOS.Api;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ChoreApiTests
{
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
