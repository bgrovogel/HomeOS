namespace HomeOS.Api;

/// <summary>Rejects state-changing requests that do not come from this site or a configured origin.</summary>
internal sealed partial class RequestOriginGuard(RequestDelegate next, OriginPolicy policy, ILogger<RequestOriginGuard> logger)
{
    public Task InvokeAsync(HttpContext context)
    {
        if (policy.Permits(context.Request)) return next(context);
        LogRejected(logger);
        return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Requests must come from this HomeOS site.")
            .ExecuteAsync(context);
    }

    [LoggerMessage(EventId = 1001, Level = LogLevel.Warning, Message = "HomeOS API rejected a state-changing request from an unapproved origin")]
    private static partial void LogRejected(ILogger logger);
}
