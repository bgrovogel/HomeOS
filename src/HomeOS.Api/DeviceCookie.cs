namespace HomeOS.Api;

/// <summary>The cookie holding a paired browser's secret. Page scripts cannot read it.</summary>
internal static class DeviceCookie
{
    // Instances on different ports of one computer keep separate cookies.
    internal static string Name(HttpRequest request) => $"homeos_device_{request.Host.Port ?? (request.IsHttps ? 443 : 80)}";

    // Lax still sends the cookie when the Home Assistant sign-in page navigates back here.
    internal static void Append(HttpContext context, string secret) =>
        context.Response.Cookies.Append(Name(context.Request), secret, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = context.Request.IsHttps,
            Path = "/",
            MaxAge = TimeSpan.FromDays(90),
            IsEssential = true
        });
}
