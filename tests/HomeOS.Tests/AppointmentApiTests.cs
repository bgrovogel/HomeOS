using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class AppointmentApiTests
{
    private const string Path = "/api/v1/calendar/appointments";
    private static object Draft(string name, string day = "2028-02-29", string repeat = "None",
        string? time = null, string? end = null, string? until = null) =>
        new { name, day, repeat, time, end, until, person = "Alex", location = "Hall", notes = "Bring tea" };

    private static async Task<HttpResponseMessage> Change(HttpClient client, Uri uri, string? tag, object? draft)
    {
        using var request = new HttpRequestMessage(draft is null ? HttpMethod.Delete : HttpMethod.Put, uri);
        if (draft is not null) request.Content = JsonContent.Create(draft);
        if (tag is not null) request.Headers.Add("If-Match", tag);
        return await client.SendAsync(request);
    }

    [Test]
    public async Task CreatedAppointmentCanBeEditedThenDeleted()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(new Uri(Path, UriKind.Relative), Draft("Tea"));
        Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created),
            "A valid new appointment should return Created.");
        Uri uri = created.Headers.Location!;
        using HttpResponseMessage fetched = await client.GetAsync(uri);

        // Act
        using HttpResponseMessage changed = await Change(client, uri, fetched.Headers.ETag!.Tag, Draft("Coffee", time: "09:00:00", end: "10:00:00"));
        using JsonDocument? details = await client.GetFromJsonAsync<JsonDocument>(uri);
        using HttpResponseMessage deleted = await Change(client, uri, changed.Headers.ETag!.Tag, null);
        using HttpResponseMessage after = await client.GetAsync(uri);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(changed.StatusCode, Is.EqualTo(HttpStatusCode.OK),
                "An edit with the current version should succeed.");
            Assert.That(details!.RootElement.GetProperty("name").GetString(), Is.EqualTo("Coffee"),
                "Reading the edited appointment should return its new title.");
            Assert.That(details.RootElement.GetProperty("notes").GetString(), Is.EqualTo("Bring tea"),
                "Reading the edited appointment should preserve the notes.");
            Assert.That(details.RootElement.GetProperty("end").GetString(), Is.EqualTo("10:00:00"),
                "The edited appointment should retain its end time.");
            Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.NoContent),
                "Deleting an existing appointment should return No Content.");
            Assert.That(after.StatusCode, Is.EqualTo(HttpStatusCode.NotFound),
                "The deleted appointment should no longer be retrievable.");
        }
    }

    [TestCase("two\nlines")]
    [TestCase("0123456789012345678901234567890123456789012345678901234567890")]
    public async Task InvalidCategoriesAreRejected(string category)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var path = new Uri(Path, UriKind.Relative);
        var body = new { name = "Practice", person = "Family", day = "2028-02-29", repeat = "None", category };

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(path, body);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
            "Control characters and categories longer than sixty characters should be rejected.");
    }

    [TestCase(" ", "None", null, null, null)]
    [TestCase("Work", "Daily", null, null, "2028-02-01")]
    [TestCase("Work", "Unknown", null, null, null)]
    [TestCase("Work", "None", null, "11:00:00", null)]
    [TestCase("Work", "None", "11:00:00", "11:00:00", null)]
    [TestCase("Work", "Weekdays", null, null, null)]
    public async Task InvalidDraftIsRejected(string name, string repeat, string? time, string? end, string? until)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        object draft = Draft(name, "2028-02-26", repeat, time, end, until);

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(new Uri(Path, UriKind.Relative), draft);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
            "A draft with invalid appointment data should be rejected.");
    }

    [Test]
    public async Task SimultaneousChangesAllowOnlyOneWriter()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var uri = new Uri(Path + "/lesson", UriKind.Relative);
        using HttpResponseMessage original = await client.GetAsync(uri);
        string? tag = original.Headers.ETag?.Tag;

        // Act
        HttpResponseMessage[] writes = await Task.WhenAll(Change(client, uri, tag, Draft("A")), Change(client, uri, tag, Draft("B")));
        using HttpResponseMessage missing = await Change(client, uri, null, null);
        using HttpResponseMessage imported = await Change(client, new Uri(Path + "/holiday", UriKind.Relative), tag, null);

        // Assert
        using HttpResponseMessage first = writes[0];
        using HttpResponseMessage second = writes[1];
        using (Assert.EnterMultipleScope())
        {
            Assert.That(writes.Select(write => write.StatusCode), Is.EquivalentTo(new[] { HttpStatusCode.OK, HttpStatusCode.PreconditionFailed }),
                "Concurrent edits should yield exactly one success and one version conflict.");
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionRequired),
                "An edit without its version tag should require a precondition.");
            Assert.That(imported.StatusCode, Is.EqualTo(HttpStatusCode.NotFound),
                "Imported appointments should be unavailable through the edit endpoint.");
        }
    }

    [Test]
    public async Task DetachedDateSurvivesSeriesChangesAndRemoval()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var series = new Uri(Path + "/practice", UriKind.Relative);
        var occurrence = new Uri(Path + "/practice?occurrence=2028-02-28", UriKind.Relative);
        using HttpResponseMessage original = await client.GetAsync(series);

        // Act
        using HttpResponseMessage moved = await Change(client, occurrence, original.Headers.ETag?.Tag, Draft("Detached"));
        using HttpResponseMessage current = await client.GetAsync(series);
        using HttpResponseMessage changed = await Change(client, series, current.Headers.ETag?.Tag, Draft("Renamed", "2028-02-28", "Daily"));
        using HttpResponseMessage skipped = await Change(client, occurrence, changed.Headers.ETag?.Tag, null);
        using HttpResponseMessage removed = await Change(client, new Uri(Path + "/practice?occurrence=2028-03-01", UriKind.Relative), changed.Headers.ETag?.Tag, null);
        using HttpResponseMessage remaining = await client.GetAsync(series);
        using HttpResponseMessage deleted = await Change(client, series, remaining.Headers.ETag?.Tag, null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(moved.StatusCode, Is.EqualTo(HttpStatusCode.Created),
                "Moving a single occurrence should create a detached appointment.");
            Assert.That(skipped.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
                "Trying to edit an excluded day should be rejected.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent),
                "Removing an occurrence should leave the rest of its series intact.");
            Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.NoContent),
                "Deleting the original series should succeed.");
        }
        using HttpResponseMessage detached = await client.GetAsync(moved.Headers.Location);
        Assert.That(detached.StatusCode, Is.EqualTo(HttpStatusCode.OK),
            "The detached appointment should remain after the original series is deleted.");
    }

    [Test]
    public async Task InvalidDetachedEditLeavesOriginalOccurrenceIntact()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var uri = new Uri(Path + "/practice", UriKind.Relative);
        var date = new Uri(Path + "/practice?occurrence=2028-02-28", UriKind.Relative);
        using HttpResponseMessage original = await client.GetAsync(uri);

        // Act
        using HttpResponseMessage bad = await Change(client, date, original.Headers.ETag?.Tag, Draft("Invalid", repeat: "Daily"));
        using HttpResponseMessage after = await client.GetAsync(uri);
        using JsonDocument? agenda = await client.GetFromJsonAsync<JsonDocument>(
            new Uri("/api/v1/calendar/agenda?day=2028-02-28", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(bad.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
                "An invalid appointment change should return Bad Request.");
            Assert.That(after.Headers.ETag, Is.EqualTo(original.Headers.ETag),
                "A rejected change should leave the stored version unchanged.");
            Assert.That(agenda!.RootElement[0].GetProperty("id").GetString(), Is.EqualTo("practice"),
                "A rejected change should leave the original appointment in the agenda.");
        }
    }
}
