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
        string.Concat(events.Select(eventSource => "BEGIN:VEVENT\r\n" + eventSource.Replace("\n", "\r\n", StringComparison.Ordinal) +
            "\r\nEND:VEVENT\r\n")) + "END:VCALENDAR\r\n";

    [Test]
    public void ImportedCalendarPreservesCategoriesForFiltering()
    {
        // Arrange
        string input = Calendar("UID:one\nDTSTART;VALUE=DATE:20270314\nSUMMARY:Rehearsal\nCATEGORIES:Music,School");

        // Act
        IReadOnlyList<ImportedEvent> events = CalendarImport.Parse(input, "Family", Today, Chicago);

        // Assert
        string[] expected = ["Music", "School"];
        Assert.That(events.Single().Categories, Is.EquivalentTo(expected),
            "A single imported occurrence should match every category from its calendar.");
    }

    [Test]
    public void ImportConvertsUtcAcrossDstAndPreservesFloatingDates()
    {
        // Arrange
        string input = Calendar("UID:a\nDTSTART:20270313T140000Z\nRRULE:FREQ=DAILY;COUNT=2\nSUMMARY:Meeting",
            "UID:b\nDTSTART;VALUE=DATE:20270315", "UID:c\nDTSTART:20270316T080000\nSUMMARY:School");

        // Act
        IReadOnlyList<ImportedEvent> events = CalendarImport.Parse(input, "Alex", Today, Chicago);

        // Assert
        // Prerequisite before accessing the third occurrence.
        Assert.That(events.Select(entry => entry.Time), Is.EqualTo(new TimeOnly?[] { new(8, 0), new(9, 0), null, new(8, 0) }),
            "Imported occurrences should preserve their local times and all-day status across DST.");

        using (Assert.EnterMultipleScope())
        {
            Assert.That(events[2].Name, Is.EqualTo("Busy"), "An event without a title should display Busy.");
            Assert.That(events[2].Day, Is.EqualTo(new DateOnly(2027, 3, 15)),
                "The all-day event should keep its original local date.");
            Assert.That(events.Select(entry => entry.Person), Is.All.EqualTo("Alex"),
                "Every imported event should use the assigned feed owner.");
            Assert.That(events.Select(entry => entry.Id), Is.Unique, "Each imported occurrence should have a unique agenda ID.");
        }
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
        Assert.That(events.Select(entry => entry.Day.Day), Is.EqualTo(new List<int> { 11, 15 }),
            "The feed should omit cancelled dates and include moved occurrences.");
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
        // Prerequisite before reading the last occurrence.
        Assert.That(events.Select(entry => entry.Day), Is.EqualTo(new[] { Today.AddDays(-7), Today.AddDays(92) }),
            "The import should include both endpoints of the configured date window.");

        Assert.That(events[1].Time, Is.EqualTo(new TimeOnly(8, 30)),
            "The last imported occurrence should keep its local start time.");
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
        using (Assert.EnterMultipleScope())
        {
            Assert.That(stale.Stale, Is.True, "A failed refresh should mark cached events stale.");
            Assert.That(stale.Events, Has.Count.EqualTo(1),
                "A failed refresh should retain the existing cached occurrence.");
            Assert.That(feed.Current.Stale, Is.False, "A successful refresh should clear the stale marker.");
            Assert.That(feed.Current.Events, Is.Empty,
                "A successful refresh with an empty feed should clear cached events.");
        }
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
        using (Assert.EnterMultipleScope())
        {
            Assert.That(feed.GetProperty("owner").GetString(), Is.EqualTo("Family"),
                "The development feed should identify Family as its owner.");
            Assert.That(feed.GetProperty("stale").GetBoolean(), Is.False,
                "The sample feed should report a healthy refresh.");
        }
    }
}
