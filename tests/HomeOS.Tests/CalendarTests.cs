using HomeOS.Core;
using Microsoft.AspNetCore.Mvc.Testing;
using System.Net;
using System.Text.Json;

namespace HomeOS.Tests;

public sealed class CalendarTests
{
    [Theory]
    [InlineData(6, false)]
    [InlineData(7, true)]
    [InlineData(3652058 - 92, true)]
    [InlineData(3652058 - 91, false)]
    public void BoundariesPreventOverflow(int number, bool accepted)
    {
        var day = DateOnly.FromDayNumber(number);
        var range = CalendarWindow.Around(day);
        Assert.Equal(accepted, range is not null);
        if (accepted)
        {
            Assert.NotNull(range);
            Assert.Equal(number - 7, range.Start.DayNumber);
            Assert.Equal(number + 92, range.End.DayNumber);
        }
    }

    [Fact]
    public async Task LeapDayContract()
    {
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        using var response = await client.GetAsync(new Uri("/api/v1/calendar/window?day=2028-02-29", UriKind.Relative), TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Equal("2028-02-22", json.RootElement.GetProperty("start").GetString());
        Assert.Equal("2028-05-31", json.RootElement.GetProperty("end").GetString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("?day=2027-02-29")]
    [InlineData("?day=9999-12-31")]
    [InlineData("?day=01-01-2026")]
    public async Task RejectInvalidDates(string query)
    {
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient();
        using var response = await client.GetAsync(new Uri("/api/v1/calendar/window" + query, UriKind.Relative), TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }
}
