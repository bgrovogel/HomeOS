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
        DisplayManagement.Map(routes);
        routes.MapGet("/camera", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            Describe(context, access, relay));
        routes.MapGet("/snapshot", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, relay.Primary, (_, token) => relay.SnapshotAsync(token)));
        routes.MapPost("/stream", (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, relay.Primary, (viewer, token) => relay.OpenAsync(viewer.Version, null, token), write: true));
        routes.MapDelete("/stream", async (HttpContext context, CameraPilotAccess access, CameraPilotRelay relay) =>
        {
            if (Viewer(context, access, write: true) is not { } viewer) return Results.Unauthorized();
            await relay.StopAsync(viewer.Version, null).WaitAsync(context.RequestAborted);
            return Results.NoContent();
        });
        routes.MapGet("/cameras", Catalog);
        routes.MapPost("/cameras/{key}/images", ImageStreamAsync);
        routes.MapGet("/cameras/{key}/snapshot", (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, key, (_, token) => relay.SnapshotAsync(key, token)));
        routes.MapPost("/cameras/{key}/stream", (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, key, (viewer, token) => relay.OpenAsync(viewer.Version, key, token), write: true));
        routes.MapDelete("/cameras/{key}/stream", async (HttpContext context, string key, CameraPilotAccess access, CameraPilotRelay relay) =>
        {
            if (Viewer(context, access, write: true) is not { } viewer) return Results.Unauthorized();
            await relay.StopAsync(viewer.Version, key).WaitAsync(context.RequestAborted);
            return Results.NoContent();
        });
        routes.MapGet("/media/{id}", (HttpContext context, string id, CameraPilotAccess access, CameraPilotRelay relay) =>
            RelayAsync(context, access, null, (viewer, token) => relay.MediaAsync(viewer.Version, id, context.Request.Query, token)));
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
        CameraDisplay? viewer = access.Viewer(cookie, origin, proof);
        if (viewer is null)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (!viewer.Allows(key))
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        Guid device = (context.Items[typeof(PairedDevice)] as PairedDevice)?.Id ?? Guid.Empty;
        // Checked before every frame, so removing the device or narrowing its cameras stops an open stream.
        await relay.ImagesAsync(viewer.Version, context, key,
            () => access.Viewer(cookie, origin, proof) == viewer && devices.Holds(device));
    }

    private static IResult Pair(CameraPilotPairRequest body, HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        if (access.Pair(body.Code, origin, body.Proof, body.Trusted) is not { } token) return Results.Unauthorized();
        CookieOptions cookie = Cookie(context);
        if (access.Viewer(token, origin, body.Proof) is { } viewer)
            context.Response.Headers["X-HomeOS-Display-Id"] = viewer.Id.ToString("N")[..6];
        cookie.MaxAge = body.Trusted ? CameraPilotAccess.DisplayCookieLifetime : CameraPilotAccess.SessionLifetime;
        context.Response.Cookies.Append(CookieName(context), token, cookie);
        return Results.NoContent();
    }

    private static IResult Read(HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context) is not { } origin) return Results.NotFound();
        return Session(context, access, origin) is not null ? Results.NoContent() : Results.Unauthorized();
    }

    private static IResult Catalog(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (BrowserOrigin(context) is not { } origin) return Results.Unauthorized();
        return Session(context, access, origin) is { } viewer ? relay.DescribeAll(viewer) : Results.Unauthorized();
    }

    private static CameraDisplay? Session(HttpContext context, CameraPilotAccess access, string origin)
    {
        string? token = context.Request.Cookies[CookieName(context)];
        string? proof = context.Request.Headers["X-HomeOS-Camera-Proof"];
        if (token is null || access.Viewer(token, origin, proof) is not { } viewer) return null;
        context.Response.Headers["X-HomeOS-Display-Version"] = viewer.Version.ToString();
        context.Response.Headers["X-HomeOS-Display-Id"] = viewer.Id.ToString("N")[..6];
        if (!viewer.Trusted) return viewer;
        CookieOptions cookie = Cookie(context);
        cookie.MaxAge = CameraPilotAccess.DisplayCookieLifetime;
        context.Response.Cookies.Append(CookieName(context), token, cookie);
        context.Response.Headers["X-HomeOS-Camera-Access"] = "trusted";
        return viewer;
    }

    private static IResult Revoke(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        CameraDisplay? viewer = Viewer(context, access, write: true);
        if (viewer is null || !access.Change(viewer.Id, viewer.Version, null)) return Results.Unauthorized();
        relay.StopDisplay(viewer.Version);
        context.Response.Cookies.Delete(CookieName(context), Cookie(context));
        return Results.NoContent();
    }

    internal static CameraDisplay? Viewer(HttpContext context, CameraPilotAccess access, bool write = false) =>
        BrowserOrigin(context, write) is { } origin ?
            access.Viewer(context.Request.Cookies[CookieName(context)], origin, context.Request.Headers["X-HomeOS-Camera-Proof"]) : null;

    private static IResult Describe(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (Viewer(context, access) is not { } viewer) return Results.Unauthorized();
        return viewer.Allows(relay.Primary) ? relay.Describe() : Results.NotFound();
    }

    private static async Task<IResult> RelayAsync(HttpContext context, CameraPilotAccess access,
        string? key, Func<CameraDisplay, CancellationToken, Task<IResult>> action, bool write = false)
    {
        if (Viewer(context, access, write) is not { } viewer) return Results.Unauthorized();
        if (!viewer.PermitsResource(key)) return Results.NotFound();
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        try
        {
            IResult result = await action(viewer, context.RequestAborted);
            return Viewer(context, access, write) == viewer ? result : Results.Unauthorized();
        }
        catch (Exception error) when (!context.RequestAborted.IsCancellationRequested &&
            error is HttpRequestException or TaskCanceledException or InvalidDataException or System.Net.WebSockets.WebSocketException
                or System.Text.Json.JsonException or InvalidOperationException or System.Security.Cryptography.CryptographicException)
        {
            return Results.StatusCode(502);
        }
    }

    internal static string? BrowserOrigin(HttpContext context, bool write = false)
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
