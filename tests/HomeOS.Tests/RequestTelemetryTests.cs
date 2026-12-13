using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;
using NSubstitute;
using System.Collections.Concurrent;
using System.Diagnostics.Metrics;
using System.Net;

namespace HomeOS.Tests;

[TestFixture]
public sealed class RequestTelemetryTests
{
    [Test]
    public async Task RecordsBoundedRequestMetricsAndOmitsQueryValuesFromLogs()
    {
        // Arrange
        const string marker = "synthetic-private-query";
        const string route = "/api/v1/calendar/window";
        ConcurrentQueue<string> requests = new();
        ConcurrentQueue<double> durations = new();
        using MeterListener listener = new();
        listener.InstrumentPublished = (instrument, activeListener) =>
        {
            if (instrument.Meter.Name == "HomeOS.Api") activeListener.EnableMeasurementEvents(instrument);
        };
        listener.SetMeasurementEventCallback<long>((instrument, value, tags, _) =>
        {
            if (instrument.Name == "homeos.api.requests")
                requests.Enqueue($"{value}|{string.Join('|', tags.ToArray().Select(tag => $"{tag.Key}={tag.Value}"))}");
        });
        listener.SetMeasurementEventCallback<double>((instrument, value, _, _) =>
        {
            if (instrument.Name == "homeos.api.duration") durations.Enqueue(value);
        });
        listener.Start();

        ILogger logger = Substitute.For<ILogger>();
        logger.IsEnabled(Arg.Any<LogLevel>()).Returns(true);
        ILoggerProvider provider = Substitute.For<ILoggerProvider>();
        provider.CreateLogger(Arg.Any<string>()).Returns(logger);
        await using IsolatedHost isolated = new();
        using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> host = isolated.WithWebHostBuilder(builder =>
            builder.ConfigureLogging(logging =>
            {
                logging.ClearProviders();
                logging.AddFilter("HomeOS.Api.RequestTelemetry", LogLevel.Debug);
                logging.AddProvider(provider);
            }));
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(new Uri($"{route}?day={marker}", UriKind.Relative));
        string[] logs = logger.ReceivedCalls().Where(call => call.GetMethodInfo().Name == "Log")
            .Select(call => call.GetArguments()[2]?.ToString() ?? string.Empty).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The synthetic query must reach the rejected request path.");
            Assert.That(requests, Is.EqualTo(new[] { $"1|http.route={route}|http.request.method=GET|http.response.status_code=400" }),
                "Request metrics must contain exactly the configured route, method and status.");
            Assert.That(durations, Has.Count.EqualTo(1).And.All.GreaterThanOrEqualTo(0.0), "The rejected request must still record elapsed time.");
            Assert.That(logs, Has.Some.Contains($"HomeOS API GET {route} finished with status 400"), "The API should log a stable route and outcome.");
            Assert.That(logs, Has.None.Contains(marker), "Request logging must exclude the synthetic private query value.");
        }
    }
}
