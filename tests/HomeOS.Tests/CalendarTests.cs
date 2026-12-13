using HomeOS.Core;
using System.Net;
using System.Reflection;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CalendarTests
{
    [TestCase(6, false)]
    [TestCase(7, true)]
    [TestCase(3652058 - 92, true)]
    [TestCase(3652058 - 91, false)]
    public void AroundAtDateLimitsPreventsOverflow(int number, bool accepted)
    {
        // Arrange
        var day = DateOnly.FromDayNumber(number);
        CalendarWindow? expected = accepted ? new CalendarWindow(day.AddDays(-7), day.AddDays(92)) : null;

        // Act
        var actual = CalendarWindow.Around(day);

        // Assert
        Assert.That(actual, Is.EqualTo(expected), "The import window should include the expected first and last days.");
    }

    [Test]
    public void AroundOverGregorianCyclePreservesInclusiveSpan()
    {
        // Arrange
        var first = new DateOnly(2000, 1, 1);
        IEnumerable<DateOnly> days = Enumerable.Range(0, 146097).Select(first.AddDays);

        // Act
        bool valid = days.All(day => CalendarWindow.Around(day) is { } window
            && day.DayNumber - window.Start.DayNumber == 7
            && window.End.DayNumber - window.Start.DayNumber == 99);

        // Assert
        Assert.That(valid, Is.True, "The window bounds should hold for every day in a Gregorian calendar cycle.");
    }

    [Test]
    public void CoreAssemblyReferencesStayIndependent()
    {
        // Arrange
        Assembly assembly = typeof(CalendarWindow).Assembly;

        // Act
        IEnumerable<string?> references = assembly.GetReferencedAssemblies().Select(reference => reference.Name);

        // Assert
        Assert.That(references.Except(["netstandard"]), Is.All.StartsWith("System."),
            "The Core assembly should depend only on runtime assemblies.");
    }

    [Test]
    public async Task WindowLeapDayReturnsInclusiveDates()
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var url = new Uri("/api/v1/calendar/window?day=2028-02-29", UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.GetAsync(url);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK),
                "The calendar window endpoint should accept a valid leap day.");
            Assert.That(json.RootElement.GetProperty("start").GetString(), Is.EqualTo("2028-02-22"),
                "The import window should start seven days before the reference date.");
            Assert.That(json.RootElement.GetProperty("end").GetString(), Is.EqualTo("2028-05-31"),
                "The import window should end ninety-two days after the reference date.");
        }
    }

    [TestCase("")]
    [TestCase("?day=2027-02-29")]
    [TestCase("?day=9999-12-31")]
    [TestCase("?day=01-01-2026")]
    public async Task WindowInvalidInputReturnsProblemDetails(string query)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        var url = new Uri("/api/v1/calendar/window" + query, UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.GetAsync(url);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest),
                "The calendar window endpoint should reject this invalid request.");
            Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("application/problem+json"),
                "Invalid dates should return a machine-readable Problem Details response.");
        }
    }
}

