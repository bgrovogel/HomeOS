using Microsoft.AspNetCore.Mvc.Testing;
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
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        using var created = await client.PostAsJsonAsync(new Uri(Path, UriKind.Relative), Draft("Tea"));
        Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created));
        var uri = created.Headers.Location!;
        using var fetched = await client.GetAsync(uri);

        // Act
        using var changed = await Change(client, uri, fetched.Headers.ETag!.Tag, Draft("Coffee", time: "09:00:00", end: "10:00:00"));
        using var details = await client.GetFromJsonAsync<JsonDocument>(uri);
        using var deleted = await Change(client, uri, changed.Headers.ETag!.Tag, null);
        using var after = await client.GetAsync(uri);

        // Assert
        Assert.That(changed.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(details!.RootElement.GetProperty("name").GetString(), Is.EqualTo("Coffee"));
        Assert.That(details.RootElement.GetProperty("notes").GetString(), Is.EqualTo("Bring tea"));
        Assert.That(details.RootElement.GetProperty("end").GetString(), Is.EqualTo("10:00:00"));
        Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
        Assert.That(after.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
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
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        var draft = Draft(name, "2028-02-26", repeat, time, end, until);

        // Act
        using var response = await client.PostAsJsonAsync(new Uri(Path, UriKind.Relative), draft);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
    }

    [Test]
    public async Task SimultaneousChangesAllowOnlyOneWriter()
    {
        // Arrange
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        var uri = new Uri(Path + "/lesson", UriKind.Relative);
        using var original = await client.GetAsync(uri);
        var tag = original.Headers.ETag?.Tag;

        // Act
        var writes = await Task.WhenAll(Change(client, uri, tag, Draft("A")), Change(client, uri, tag, Draft("B")));
        using var missing = await Change(client, uri, null, null);
        using var imported = await Change(client, new Uri(Path + "/holiday", UriKind.Relative), tag, null);

        // Assert
        using var first = writes[0];
        using var second = writes[1];
        Assert.That(writes.Select(w => w.StatusCode), Is.EquivalentTo(new[] { HttpStatusCode.OK, HttpStatusCode.PreconditionFailed }));
        Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionRequired));
        Assert.That(imported.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    [Test]
    public async Task DetachedDateSurvivesSeriesChangesAndRemoval()
    {
        // Arrange
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        var series = new Uri(Path + "/practice", UriKind.Relative);
        var occurrence = new Uri(Path + "/practice?occurrence=2028-02-28", UriKind.Relative);
        using var original = await client.GetAsync(series);

        // Act
        using var moved = await Change(client, occurrence, original.Headers.ETag?.Tag, Draft("Detached"));
        using var current = await client.GetAsync(series);
        using var changed = await Change(client, series, current.Headers.ETag?.Tag, Draft("Renamed", "2028-02-28", "Daily"));
        using var skipped = await Change(client, occurrence, changed.Headers.ETag?.Tag, null);
        using var removed = await Change(client, new Uri(Path + "/practice?occurrence=2028-03-01", UriKind.Relative), changed.Headers.ETag?.Tag, null);
        using var remaining = await client.GetAsync(series);
        using var deleted = await Change(client, series, remaining.Headers.ETag?.Tag, null);

        // Assert
        Assert.That(moved.StatusCode, Is.EqualTo(HttpStatusCode.Created));
        Assert.That(skipped.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
        Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
        using var detached = await client.GetAsync(moved.Headers.Location);
        Assert.That(detached.StatusCode, Is.EqualTo(HttpStatusCode.OK));
    }

    [Test]
    public async Task InvalidDetachedEditLeavesOriginalOccurrenceIntact()
    {
        // Arrange
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        var uri = new Uri(Path + "/practice", UriKind.Relative);
        var date = new Uri(Path + "/practice?occurrence=2028-02-28", UriKind.Relative);
        using var original = await client.GetAsync(uri);

        // Act
        using var bad = await Change(client, date, original.Headers.ETag?.Tag, Draft("Invalid", repeat: "Daily"));
        using var after = await client.GetAsync(uri);
        using var agenda = await client.GetFromJsonAsync<JsonDocument>(
            new Uri("/api/v1/calendar/agenda?day=2028-02-28", UriKind.Relative));

        // Assert
        Assert.That(bad.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        Assert.That(after.Headers.ETag, Is.EqualTo(original.Headers.ETag));
        Assert.That(agenda!.RootElement[0].GetProperty("id").GetString(), Is.EqualTo("practice"));
    }
}
