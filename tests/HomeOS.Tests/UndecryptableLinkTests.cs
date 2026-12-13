using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;
using System.Net.Http.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class UndecryptableLinkTests
{
    private static readonly Uri Route = new("/api/v1/calendar/feeds", UriKind.Relative);
    private const string Secret = "synthetic-undecryptable-token";
    private static readonly object Request = new { provider = "Apple", owner = "Jordan", url = $"webcal://p01-caldav.icloud.com/published/2/{Secret}" };

    private static async Task<string> AwaitStaleAsync(HttpClient client)
    {
        // Yield to the refresh worker; the stale flag appears once decryption has failed.
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        string listing = await client.GetStringAsync(Route, deadline.Token);
        while (!listing.Contains("\"stale\":true", StringComparison.Ordinal))
        {
            await Task.Delay(20, deadline.Token);
            listing = await client.GetStringAsync(Route, deadline.Token);
        }

        return listing;
    }

    [Test]
    public async Task LostKeysMarkLinksStaleAndLogWithoutUrlOrCiphertext()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-lost-keys-");
        string database = Path.Combine(root.FullName, "data", "calendar.db");
        Directory.CreateDirectory(Path.GetDirectoryName(database)!);
        string household = Guid.NewGuid().ToString();
        using var first = new FeedHandlerStub();
        using var second = new FeedHandlerStub();
        using var logs = new CapturedLogs();
        try
        {
            await using (var app = new IsolatedHost("Local", database, household, first, keyRing: Path.Combine(root.FullName, "old-keys")))
            {
                using HttpClient client = app.CreateClient();
                using HttpResponseMessage created = await client.PostAsJsonAsync(Route, Request);
                Assert.That(created.StatusCode, Is.EqualTo(System.Net.HttpStatusCode.Created), "The synthetic provider link should be created.");
            }

            // Act
            await using var lost = new IsolatedHost("Local", database, household, second, keyRing: Path.Combine(root.FullName, "empty-keys"));
            using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> logged = lost.WithWebHostBuilder(builder => builder.ConfigureLogging(logging => logging.AddProvider(logs)));
            using HttpClient reader = logged.CreateClient();
            string listing = await AwaitStaleAsync(reader);
            string[] messages = [.. logs.Messages];

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(listing, Does.Not.Contain(Secret), "The listing should not expose the private credential.");
                Assert.That(second.Contacted.Task.IsCompleted, Is.False, "An undecryptable link should never reach the provider.");
                Assert.That(messages, Has.Some.Contain("could not be decrypted"),
                    "The operator should see that a saved link needs to be relinked.");
                Assert.That(messages, Has.None.Contain(Secret).And.None.Contain("icloud").And.None.Contain("p01-caldav"),
                    "Log output must not reveal any part of the private URL.");
                Assert.That(messages, Has.None.Contain("CfDJ8"), "Log output must not reveal protected ciphertext.");
            }
        }
        finally { root.Delete(true); }
    }
}
