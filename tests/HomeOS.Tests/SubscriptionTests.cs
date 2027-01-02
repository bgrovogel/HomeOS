using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class SubscriptionTests
{
    private static readonly Uri Feeds = new("/api/v1/calendar/feeds", UriKind.Relative);

    [TestCase("Google", "https://calendar.google.com/calendar/ical/demo/private-test/basic.ics")]
    [TestCase("Apple", "webcal://p01-caldav.icloud.com/published/2/private-test")]
    [TestCase("Outlook", "https://outlook.office365.com/owa/calendar/private-test/calendar.ics")]
    public async Task SubscriptionsFilterByOwnerAndUnlinkWithoutExposingUrls(string provider, string url)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var body = new { owner = "Alex", provider, url };
        var alex = new Uri("/api/v1/calendar/agenda?day=2028-02-29&owner=Alex", UriKind.Relative);
        var sam = new Uri("/api/v1/calendar/agenda?day=2028-02-29&owner=Sam", UriKind.Relative);

        // Act
        using HttpResponseMessage created = await client.PostAsJsonAsync(Feeds, body);
        using HttpResponseMessage duplicate = await client.PostAsJsonAsync(Feeds, body);
        string listing = await client.GetStringAsync(Feeds);
        string own = await client.GetStringAsync(alex);
        string other = await client.GetStringAsync(sam);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created),
                "Linking the first subscription should succeed.");
            Assert.That(duplicate.StatusCode, Is.EqualTo(HttpStatusCode.Conflict),
                "Linking the same source again should return Conflict.");
            Assert.That(listing, Does.Not.Contain("private-test").And.Contain(provider),
                "The subscription list should identify the provider without leaking the URL credential.");
            using var data = JsonDocument.Parse(own);
            string? source = data.RootElement.EnumerateArray().Single(entry =>
                entry.GetProperty("name").GetString() == "Sample appointment").GetProperty("calendarId").GetString();
            Assert.That(source, Is.EqualTo(new Uri(client.BaseAddress!, created.Headers.Location!).Segments.Last()),
                "Imported events must keep the subscription identity used by the filter.");
            Assert.That(own, Does.Contain("Sample appointment"), "The selected owner should see the imported appointment.");
            Assert.That(other, Does.Not.Contain("Sample appointment"),
                "An unrelated owner should not see the imported appointment.");
        }
        using HttpResponseMessage deleted = await client.DeleteAsync(created.Headers.Location);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.NoContent),
                "Removing an existing subscription should return No Content.");
            Assert.That(await client.GetStringAsync(alex), Does.Not.Contain("Sample appointment"),
                "Removing the subscription should clear its imported appointment.");
        }
    }

    [TestCase("Apple", "https://icloud.com.invalid/example")]
    [TestCase("Google", "https://calendar.google.com/calendar/u/0?cid=synthetic-invite")]
    [TestCase("Google", "http://calendar.google.com/calendar/ical/demo/basic.ics")]
    [TestCase("Google", "https://calendar.google.com:8000/calendar/ical/demo/basic.ics")]
    [TestCase("Outlook", "https://outlook.live.com@other.invalid/example")]
    [TestCase("Other", "https://calendar.google.com/calendar/ical/demo/basic.ics")]
    public async Task InvalidProviderLinksAreRejected(string provider, string url)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(Feeds, new { provider, owner = "Family", url });

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
            "The link endpoint should reject an unsupported or unsafe feed URL.");
    }
}
