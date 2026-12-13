using HomeOS.Api;
using HomeOS.Core;
using Microsoft.Extensions.Time.Testing;

namespace HomeOS.Tests;

[TestFixture]
public sealed class FeedRefreshTests
{
    private static async Task AwaitStatusAsync(CalendarFeed feed, bool stale)
    {
        // Yield to the worker and async file reads even on a single-core runner.
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (feed.Status.Single().Stale != stale)
            await Task.Delay(20, deadline.Token);
    }

    [Test]
    public async Task ScheduledRefreshKeepsLastGoodCopyUntilReplacement()
    {
        // Arrange
        var clock = new FakeTimeProvider(new DateTimeOffset(2028, 2, 29, 12, 0, 0, TimeSpan.Zero));
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-calendar-");
        var id = Guid.NewGuid();
        string database = Path.Combine(root.FullName, "pilot.db");
        DirectoryInfo folder = Directory.CreateDirectory(Path.Combine(database + ".feeds", id.ToString("N")));
        string source = Path.Combine(folder.FullName, "Family.ics");
        var profile = new HostingProfile("Local", id, new Microsoft.Data.Sqlite.SqliteConnectionStringBuilder { DataSource = database }.ToString());
        using var feed = new CalendarFeed(profile, clock);
        const string content = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20280229\r\nSUMMARY:Trip\r\nEND:VEVENT\r\nEND:VCALENDAR";
        try
        {
            await File.WriteAllTextAsync(source, content);
            await feed.StartAsync(CancellationToken.None);
            File.Delete(source);

            // Act
            clock.Advance(TimeSpan.FromMinutes(9));
            FeedHealth early = feed.Status.Single();
            clock.Advance(TimeSpan.FromMinutes(1));
            await AwaitStatusAsync(feed, true);
            ImportedEvent retained = feed.Events.Single();
            await File.WriteAllTextAsync(source, content.Replace("Trip", "Picnic", StringComparison.Ordinal));
            clock.Advance(TimeSpan.FromMinutes(10));

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(early.Stale, Is.False, "A successful initial refresh should report fresh data.");
                Assert.That(retained.Name, Is.EqualTo("Trip"), "A failed refresh should retain the last successful event.");
            }
            await AwaitStatusAsync(feed, false);
            Assert.That(feed.Events.Single().Name, Is.EqualTo("Picnic"),
                "After recovery the next refresh should replace the old event.");
        }
        finally
        {
            await feed.StopAsync(CancellationToken.None);
            root.Delete(true);
        }
    }
}
