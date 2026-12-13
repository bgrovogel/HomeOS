using System.Net;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class AgendaApiTests
{
    [TestCase("day=2028-02-29", HttpStatusCode.OK)]
    [TestCase("day=2028-02-29&days=42&owner=Alex", HttpStatusCode.OK)]
    [TestCase("", HttpStatusCode.BadRequest)]
    [TestCase("day=2027-02-29", HttpStatusCode.BadRequest)]
    [TestCase("day=9999-12-31&days=2", HttpStatusCode.BadRequest)]
    [TestCase("day=2028-02-29&days=0", HttpStatusCode.BadRequest)]
    [TestCase("day=2028-02-29&days=43", HttpStatusCode.BadRequest)]
    [TestCase("day=2028-02-29&days=abc", HttpStatusCode.BadRequest)]
    [TestCase("day=2028-02-29&owner=%20", HttpStatusCode.BadRequest)]
    public async Task AgendaAcceptsOnlyValidDisplayWindows(string query, HttpStatusCode expected)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var url = new Uri("/api/v1/calendar/agenda?" + query, UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.GetAsync(url);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(expected),
            "The agenda should accept only valid request parameters.");
        string media = expected == HttpStatusCode.OK ? "application/json" : "application/problem+json";
        Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo(media),
            "The agenda response should use the expected JSON media type.");
    }

    [Test]
    public async Task AgendaReturnsOnlyRequestedDaysInChronologicalOrder()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var url = new Uri("/api/v1/calendar/agenda?day=2028-02-28&days=3&owner=Alex", UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.GetAsync(url);

        // Assert
        Assert.That(response.IsSuccessStatusCode, Is.True, "The preview should return the requested date range.");
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        (string?, string?)[] entries = document.RootElement.EnumerateArray().Select(item =>
            (item.GetProperty("occurrence").GetString(), item.GetProperty("id").GetString())).ToArray();
        Assert.That(entries, Is.EqualTo(new[] {
            ("2028-02-28", "practice"), ("2028-02-29", "holiday"), ("2028-03-01", "practice")
        }), "The agenda should preserve the expected names and dates over the requested range.");
    }
}
