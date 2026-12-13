using HomeOS.Api;
using Microsoft.Extensions.Time.Testing;

namespace HomeOS.Tests;

[TestFixture]
public sealed class FeedRefreshTests
{
    [Test]
    public async Task ScheduledRefreshKeepsLastGoodCopyUntilReplacement()
    {
        // Arrange
        var clock = new FakeTimeProvider(new DateTimeOffset(2028, 2, 29, 12, 0, 0, TimeSpan.Zero));
        var root = Directory.CreateTempSubdirectory("homeos-calendar-");
        var id = Guid.NewGuid();
        var database = Path.Combine(root.FullName, "pilot.db");
        var folder = Directory.CreateDirectory(Path.Combine(database + ".feeds", id.ToString("N")));
        var source = Path.Combine(folder.FullName, "Family.ics");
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
            var early = feed.Status.Single();
            clock.Advance(TimeSpan.FromMinutes(1));
            Assert.That(() => feed.Status.Single().Stale, Is.True.After(3000, 30));
            var retained = feed.Events.Single();
            await File.WriteAllTextAsync(source, content.Replace("Trip", "Picnic", StringComparison.Ordinal));
            clock.Advance(TimeSpan.FromMinutes(10));

            // Assert
            Assert.That(early.Stale, Is.False);
            Assert.That(retained.Name, Is.EqualTo("Trip"));
            Assert.That(() => feed.Status.Single().Stale, Is.False.After(3000, 30));
            Assert.That(feed.Events.Single().Name, Is.EqualTo("Picnic"));
        }
        finally
        {
            await feed.StopAsync(CancellationToken.None);
            root.Delete(true);
        }
    }
}
