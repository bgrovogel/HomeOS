using Microsoft.AspNetCore.Routing;
using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace HomeOS.Api;

internal sealed partial class RequestTelemetry(RequestDelegate next, ILogger<RequestTelemetry> logger, IMeterFactory meters)
{
    private const string MeterName = "HomeOS.Api";
    private readonly Counter<long> requests = meters.Create(MeterName).CreateCounter<long>("homeos.api.requests", "{request}");
    private readonly Histogram<double> duration = meters.Create(MeterName).CreateHistogram<double>("homeos.api.duration", "ms");

    public async Task InvokeAsync(HttpContext context)
    {
        string? route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText;
        if (route is null || !route.TrimStart('/').StartsWith("api/v1/", StringComparison.Ordinal))
        {
            await next(context);
            return;
        }

        long start = Stopwatch.GetTimestamp();
        bool finished = false;
        try
        {
            await next(context);
            finished = true;
        }
        finally
        {
            int status = finished ? context.Response.StatusCode : StatusCodes.Status500InternalServerError;
            Record("/" + route.TrimStart('/'), MethodLabel(context.Request.Method), status, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
        }
    }

    private void Record(string route, string method, int status, double elapsed)
    {
        TagList tags = new()
        {
            { "http.route", route },
            { "http.request.method", method },
            { "http.response.status_code", status },
        };
        requests.Add(1, tags);
        duration.Record(elapsed, tags);
        LogRequest(logger, status >= 500 ? LogLevel.Warning : LogLevel.Debug, method, route, status, elapsed);
    }

    private static string MethodLabel(string method) => method switch
    {
        "GET" or "HEAD" or "POST" or "PUT" or "PATCH" or "DELETE" or "OPTIONS" => method,
        _ => "OTHER",
    };

    [LoggerMessage(EventId = 1000, Message = "HomeOS API {Method} {RouteName} finished with status {StatusCode} in {ElapsedMs:F1} ms")]
    private static partial void LogRequest(ILogger logger, LogLevel level, string method, string routeName, int statusCode, double elapsedMs);
}
