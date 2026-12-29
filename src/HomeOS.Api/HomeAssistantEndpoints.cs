using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Device routes: Home Assistant status, manual token links and account linking.</summary>
internal static class HomeAssistantEndpoints
{
    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder devices = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/devices"));
        devices.MapGet("", Read).WithSummary("Read Home Assistant status and entity summaries").Produces<DeviceStatus>();
        devices.MapPut("/connection", LinkTokenAsync)
            .WithSummary("Link Home Assistant with a trusted address and long-lived access token")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(32_000))
            .Produces<DeviceStatus>().ProducesProblem(400).ProducesProblem(403);
        devices.MapDelete("/connection", UnlinkAsync).WithSummary("Disconnect Home Assistant").Produces<DeviceStatus>();
        devices.MapPost("/account", Begin).WithSummary("Start Home Assistant account linking")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(8_192))
            .Produces<AccountSignIn>().ProducesProblem(400).Produces(404);
        devices.MapGet("/account/callback", FinishAsync).WithSummary("Finish Home Assistant account linking").Produces(303);
    }

    private static DeviceStatus Read(HomeAssistantMonitor monitor, HomeAssistantAccount account, IConfiguration config, HostingProfile profile, HttpContext context)
    {
        context.Response.Headers.CacheControl = "no-store";
        return Describe(monitor.Current, account, config, profile);
    }

    private static async Task<IResult> LinkTokenAsync(TokenLinkRequest body, HomeAssistantMonitor monitor,
        HomeAssistantAccount account, HomeAssistantLinkStore store, IConfiguration config, HostingProfile profile, CancellationToken token)
    {
        if (!ManualTokenAllowed(config))
            return Results.Problem(statusCode: 403, title: "Manual tokens are turned off on this server. Link the Home Assistant account instead.");
        if (body.Address() is not { } origin)
            return Results.Problem(statusCode: 400, title: "Enter an http or https Home Assistant address and an access token.");
        if (body.RequiresConfirmation(origin))
            return Results.Problem(statusCode: 400, title: "Use HTTPS or confirm unencrypted HTTP for Home Assistant on another computer.");
        DeviceSnapshot snapshot = await monitor.LinkAsync(new HomeAssistantLink(origin, store.Protect(body.Token!), null), token);
        return Results.Ok(Describe(snapshot, account, config, profile));
    }

    private static async Task<DeviceStatus> UnlinkAsync(HomeAssistantMonitor monitor, HomeAssistantAccount account, IConfiguration config, HostingProfile profile,
        CancellationToken token) =>
        Describe(await monitor.UnlinkAsync(token), account, config, profile);

    private static IResult Begin(HttpContext context, HomeAssistantAccount account, AccountLinkRequest? address)
    {
        string? server = address is null ? account.Server : address.Address();
        if (server is null)
            return address is null ? Results.NotFound() : Results.Problem(statusCode: 400,
                title: "Enter an HTTPS Home Assistant address or a same-computer HTTP address.");
        return account.Begin(context.Request.Headers.Origin.ToString(), server, address is not null) is { } location
            ? Results.Ok(new AccountSignIn(location))
            : Results.Problem(statusCode: 400, title: "Start account linking from the HomeOS dashboard on this computer.");
    }

    private static async Task<IResult> FinishAsync(string? code, string? state, HomeAssistantAccount account,
        HomeAssistantMonitor monitor, HttpContext context, CancellationToken token)
    {
        (HomeAssistantLink Link, long Generation)? grant = await TryFinishAsync(account, code, state, token);
        bool linked = grant is { } signIn && await monitor.CompleteSignInAsync(signIn.Link, signIn.Generation, token);
        context.Response.Headers.Location = linked ? "/?ha=linked#settings" : "/?ha=failed#settings";
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers["Referrer-Policy"] = "no-referrer";
        return Results.StatusCode(StatusCodes.Status303SeeOther);
    }

    private static async Task<(HomeAssistantLink Link, long Generation)?> TryFinishAsync(HomeAssistantAccount account, string? code, string? state,
        CancellationToken token)
    {
        try { return await account.FinishAsync(code, state, token); }
        catch (Exception error) when (!token.IsCancellationRequested && error is HttpRequestException or TaskCanceledException
            or JsonException or InvalidDataException)
        {
            return null;
        }
    }

    // A long-lived token carries all of that user's rights, so pasting one is off unless the server allows it.
    private static bool ManualTokenAllowed(IConfiguration config) =>
        string.Equals(config["HomeOS:HomeAssistant:AllowManualToken"], "true", StringComparison.OrdinalIgnoreCase);

    private static DeviceStatus Describe(DeviceSnapshot snapshot, HomeAssistantAccount account, IConfiguration config, HostingProfile profile) =>
        new(snapshot.Status, snapshot.ConnectionMethod, snapshot.UpdatedAt, account.Server is not null, ManualTokenAllowed(config),
            [.. snapshot.Entities.Select(entity => Shown(entity, profile))]);

    // Development gets a new household at every start, so its sample data uses a fixed key to keep identifiers stable.
    private static DeviceEntity Shown(HomeOS.Core.EntitySummary entity, HostingProfile profile) =>
        new(Convert.ToHexStringLower(HMACSHA256.HashData((profile.Samples ? Guid.Empty : profile.Household).ToByteArray(),
                Encoding.UTF8.GetBytes("device:" + entity.EntityId))),
            entity.Name, entity.Value, entity.Group, entity.Camera is not null, entity.Native);
}
