namespace HomeOS.Api;

/// <summary>Refuses API requests from browsers that have not paired with this household's hub.</summary>
internal sealed class PairedDeviceGuard(RequestDelegate next, DeviceStore devices)
{
    public Task InvokeAsync(HttpContext context)
    {
        HttpRequest request = context.Request;
        if (!request.Path.StartsWithSegments("/api") || Open(request)) return next(context);
        string? secret = request.Cookies[DeviceCookie.Name(request)];
        if (devices.Accept(secret) is not { } device)
        {
            return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Pair this device to use HomeOS.")
                .ExecuteAsync(context);
        }

        context.Items[typeof(PairedDevice)] = device;
        // Every screen polls capabilities, which keeps the browser's copy from expiring while it is in use.
        if (request.Path == "/api/v1/capabilities") DeviceCookie.Append(context, secret!);
        return next(context);
    }

    private static bool Open(HttpRequest request) =>
        (HttpMethods.IsGet(request.Method) && (request.Path == "/api/v1/health" || request.Path == "/api/v1/devices/account/callback"))
        || (HttpMethods.IsPost(request.Method) && request.Path == "/api/v1/pairing");
}
