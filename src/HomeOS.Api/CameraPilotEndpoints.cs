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
    }

    private static IResult Pair(CameraPilotPairRequest body, HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        if (access.Pair(body.Code, origin) is not { } token) return Results.Unauthorized();
        CookieOptions cookie = Cookie(context);
        cookie.MaxAge = CameraPilotAccess.SessionLifetime;
        context.Response.Cookies.Append(CookieName(context), token, cookie);
        return Results.NoContent();
    }

    private static IResult Read(HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context) is not { } origin) return Results.NotFound();
        return access.Allows(context.Request.Cookies[CookieName(context)], origin) ? Results.NoContent() : Results.Unauthorized();
    }

    private static IResult Revoke(HttpContext context, CameraPilotAccess access)
    {
        if (BrowserOrigin(context, write: true) is not { } origin) return Results.NotFound();
        if (!access.Revoke(context.Request.Cookies[CookieName(context)], origin)) return Results.Unauthorized();
        context.Response.Cookies.Delete(CookieName(context), Cookie(context));
        return Results.NoContent();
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
