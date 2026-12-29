namespace HomeOS.Api;

/// <summary>Same-origin browser session routes for the explicitly enabled Local camera pilot.</summary>
internal static class CameraPilotEndpoints
{
    private const string Root = "/api/v1/camera-pilot";

    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder routes = app.MapGroup(Root);
        routes.MapPost("/session", Pair).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(512));
        routes.MapGet("/session", Read);
        routes.MapDelete("/session", Revoke);
        routes.MapGet("/camera", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            MediaAllowed(context, access) ? relay.Describe() : Results.Unauthorized());
        routes.MapGet("/snapshot", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, relay.SnapshotAsync));
        routes.MapPost("/stream", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, relay.OpenAsync, write: true));
        routes.MapDelete("/stream", async (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
        {
            if (!MediaAllowed(context, access, write: true)) return Results.Unauthorized();
            await relay.StopAsync(null).WaitAsync(context.RequestAborted);
            return Results.NoContent();
        });
        routes.MapGet("/cameras", Catalog);
        routes.MapPost("/cameras/{key}/images", ImageStreamAsync);
        routes.MapGet("/cameras/{key}/snapshot", (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, token => relay.SnapshotAsync(key, token)));
        routes.MapPost("/cameras/{key}/stream", (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, token => relay.OpenAsync(key, token), write: true));
        routes.MapDelete("/cameras/{key}/stream", async (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
        {
            if (!MediaAllowed(context, access, write: true)) return Results.Unauthorized();
            await relay.StopAsync(key).WaitAsync(context.RequestAborted);
            return Results.NoContent();
        });
        routes.MapGet("/media/{id}", (HttpContext context, string id, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, token => relay.MediaAsync(id, token)));
    }

    private static async Task ImageStreamAsync(HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay,
        DeviceStore devices)
    {
        if (BrowserOrigin(context, write: true) is not { } origin)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }
        string? cookie = context.Request.Cookies[CookieName(context)];
        string proof = context.Request.Headers["X-HomeOS-Camera-Proof"].ToString();
        Guid device = (context.Items[typeof(PairedDevice)] as PairedDevice)?.Id ?? Guid.Empty;
        // Checked before every frame, so removing the device stops an open stream.
        bool Authorized() => access.AllowsMedia(cookie, origin, proof) && devices.Holds(device);
        if (!Authorized())
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        await relay.ImagesAsync(context, key, Authorized);
    }

    private static IResult Pair(CameraPilotPairRequest body, HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        if (access.Pair(body.Code, origin, body.Proof, body.Trusted) is not { } token) return Results.Unauthorized();
        CookieOptions cookie = Cookie(context);
        cookie.MaxAge = body.Trusted ? CameraPilotAccess.DisplayCookieLifetime : CameraPilotAccess.SessionLifetime;
        context.Response.Cookies.Append(CookieName(context), token, cookie);
        return Results.NoContent();
    }

    private static IResult Read(HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context) is not { } origin) return Results.NotFound();
        return HasSession(context, access, origin) ? Results.NoContent() : Results.Unauthorized();
    }

    private static IResult Catalog(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (BrowserOrigin(context) is not { } origin) return Results.Unauthorized();
        return HasSession(context, access, origin) ? relay.DescribeAll() : Results.Unauthorized();
    }

    private static bool HasSession(HttpContext context, CameraPilotAccess access, string origin)
    {
        string? token = context.Request.Cookies[CookieName(context)];
        string? proof = context.Request.Headers["X-HomeOS-Camera-Proof"];
        if (token is null) return false;
        if (!access.Trusted(token, origin, proof)) return access.AllowsMedia(token, origin, proof);
        CookieOptions cookie = Cookie(context);
        cookie.MaxAge = CameraPilotAccess.DisplayCookieLifetime;
        context.Response.Cookies.Append(CookieName(context), token, cookie);
        context.Response.Headers["X-HomeOS-Camera-Access"] = "trusted";
        return true;
    }

    private static IResult Revoke(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        if (!access.Revoke(context.Request.Cookies[CookieName(context)], origin, context.Request.Headers["X-HomeOS-Camera-Proof"])) return Results.Unauthorized();
        relay.StopAll();
        context.Response.Cookies.Delete(CookieName(context), Cookie(context));
        return Results.NoContent();
    }

    private static bool MediaAllowed(HttpContext context, CameraPilotAccess access, bool write = false) =>
        BrowserOrigin(context, write) is { } origin &&
        access.AllowsMedia(context.Request.Cookies[CookieName(context)], origin, context.Request.Headers["X-HomeOS-Camera-Proof"]);

    private static async Task<IResult> RelayAsync(HttpContext context, CameraPilotAccess access,
        Func<CancellationToken, Task<IResult>> action, bool write = false)
    {
        if (!MediaAllowed(context, access, write)) return Results.Unauthorized();
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        try
        {
            IResult result = await action(context.RequestAborted);
            return MediaAllowed(context, access, write) ? result : Results.Unauthorized();
        }
        catch (Exception error) when (!context.RequestAborted.IsCancellationRequested &&
            error is HttpRequestException or TaskCanceledException or InvalidDataException or System.Net.WebSockets.WebSocketException
                or System.Text.Json.JsonException or InvalidOperationException or System.Security.Cryptography.CryptographicException)
        {
            return Results.StatusCode(502);
        }
    }

    private static string? BrowserOrigin(HttpContext context, bool write = false)
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
        HttpRequest request = context.Request;
        if (!LoopbackHost.IsLoopback(request.Host.Host) || request.Headers["Sec-Fetch-Site"] != "same-origin") return null;
        string origin = $"{request.Scheme}://{request.Host}";
        return !write || string.Equals(request.Headers.Origin, origin, StringComparison.OrdinalIgnoreCase) ? origin : null;
    }

    private static string CookieName(HttpContext context) =>
        $"homeos_camera_{context.Request.Host.Port ?? (context.Request.IsHttps ? 443 : 80)}";

    private static CookieOptions Cookie(HttpContext context) =>
        new() { HttpOnly = true, Secure = context.Request.IsHttps, SameSite = SameSiteMode.Strict, Path = Root };
}
