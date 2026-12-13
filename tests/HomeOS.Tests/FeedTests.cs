using HomeOS.Api;
using HomeOS.Core;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class FeedTests
{
    private static readonly DateOnly Today = new(2027, 3, 14);
    private static readonly TimeZoneInfo Chicago = TimeZoneInfo.FindSystemTimeZoneById("America/Chicago");

    private static string Calendar(params string[] events) =>
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" +
        string.Concat(events.Select(e => "BEGIN:VEVENT\r\n" + e.Replace("\n", "\r\n", StringComparison.Ordinal) +
            "\r\nEND:VEVENT\r\n")) + "END:VCALENDAR\r\n";

    [Test]
    public void ImportConvertsUtcAcrossDstAndPreservesFloatingDates()
    {
        // Arrange
        string input = Calendar("UID:a\nDTSTART:20270313T140000Z\nRRULE:FREQ=DAILY;COUNT=2\nSUMMARY:Meeting",
            "UID:b\nDTSTART;VALUE=DATE:20270315", "UID:c\nDTSTART:20270316T080000\nSUMMARY:School");

        // Act
        IReadOnlyList<ImportedEvent> events = CalendarImport.Parse(input, "Alex", Today, Chicago);

        // Assert
        Assert.That(events.Select(e => e.Time), Is.EqualTo(new TimeOnly?[] { new(8, 0), new(9, 0), null, new(8, 0) }));
        Assert.That(events[2].Name, Is.EqualTo("Busy"));
        Assert.That(events[2].Day, Is.EqualTo(new DateOnly(2027, 3, 15)));
        Assert.That(events.Select(e => e.Person), Is.All.EqualTo("Alex"));
        Assert.That(events.Select(e => e.Id), Is.Unique);
    }

    [Test]
    public void MovedAndCancelledEventsDoNotHideLaterOccurrences()
    {
        // Arrange
        string input = Calendar("UID:s\nDTSTART:20270311T140000Z\nRRULE:FREQ=DAILY;COUNT=5\nEXDATE:20270312T140000Z",
            "UID:s\nRECURRENCE-ID:20270313T140000Z\nDTSTART:20271001T140000Z",
            "UID:s\nRECURRENCE-ID:20270314T140000Z\nDTSTART:20270314T140000Z\nSTATUS:CANCELLED",
            "UID:c\nDTSTART:20270316T140000Z\nSTATUS:CANCELLED");

        // Act
        IReadOnlyList<ImportedEvent> events = CalendarImport.Parse(input, "Sam", Today, Chicago);

        // Assert
        Assert.That(events.Select(e => e.Day.Day), Is.EqualTo(new List<int> { 11, 15 }));
    }

    [Test]
    public void ImportKeepsBothEndsOfWindowAndConvertsNamedZones()
    {
        // Arrange
        string input = Calendar("UID:a\nDTSTART;VALUE=DATE:20270306", "UID:b\nDTSTART;VALUE=DATE:20270307",
            "UID:c\nDTSTART;TZID=America/New_York:20270614T093000", "UID:d\nDTSTART;VALUE=DATE:20270615");

        // Act
        IReadOnlyList<ImportedEvent> events = CalendarImport.Parse(input, "Family", Today, Chicago);

        // Assert
        Assert.That(events.Select(e => e.Day), Is.EqualTo(new[] { Today.AddDays(-7), Today.AddDays(92) }));
        Assert.That(events[1].Time, Is.EqualTo(new TimeOnly(8, 30)));
    }

    [Test]
    public void FailedRefreshRetainsLastGoodEventsAndClearsStaleAfterRecovery()
    {
        // Arrange
        var feed = new FeedCache();
        string good = Calendar("UID:a\nDTSTART;VALUE=DATE:20270314");
        feed.Refresh(good, "Alex", Today, Chicago);

        // Act
        feed.Refresh("broken", "Alex", Today, Chicago);
        FeedSnapshot stale = feed.Current;
        feed.Refresh(Calendar(), "Alex", Today, Chicago);

        // Assert
        Assert.That(stale.Stale, Is.True);
        Assert.That(stale.Events, Has.Count.EqualTo(1));
        Assert.That(feed.Current.Stale, Is.False);
        Assert.That(feed.Current.Events, Is.Empty);
    }

    [Test]
    public async Task DevelopmentReportsFeedOwnershipAndHealth()
    {
        // Arrange
        await using var host = new IsolatedHost();
        using HttpClient client = host.CreateClient();

        // Act
        using JsonDocument? result = await client.GetFromJsonAsync<JsonDocument>(new Uri("/api/v1/calendar/feeds", UriKind.Relative));

        // Assert
        JsonElement feed = result!.RootElement[0];
        Assert.That(feed.GetProperty("owner").GetString(), Is.EqualTo("Family"));
        Assert.That(feed.GetProperty("stale").GetBoolean(), Is.False);
    }
}
