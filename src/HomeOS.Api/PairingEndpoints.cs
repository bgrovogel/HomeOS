namespace HomeOS.Api;

/// <summary>Pairs browsers with the hub and lets a paired one add or remove others.</summary>
internal static partial class PairingEndpoints
{
    public static void Map(WebApplication app)
    {
        ILogger logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("HomeOS.Api.Pairing");
        RouteGroupBuilder pairing = app.MapGroup("/api/v1/pairing");

        pairing.MapPost("", (PairingRequest body, PairingCodes codes, DeviceStore devices, HttpContext context) =>
        {
            string name = body.Name?.Trim() ?? "";
            if (name.Length is 0 or > 80 || name.Any(char.IsControl))
                return Results.Problem(statusCode: 400, title: "Give this device a name of up to 80 characters.");
            if (devices.Pair(name, () => codes.Redeem(body.Code?.Trim())) is not { } secret)
                return Results.Problem(statusCode: 401, title: "That code did not work.");
            DeviceCookie.Append(context, secret);
            LogPaired(logger);
            return Results.NoContent();
        }).WithSummary("Pair this browser with a one-time code");

        pairing.MapGet("/devices", (DeviceStore devices, HttpContext context) =>
        {
            Guid current = (context.Items[typeof(PairedDevice)] as PairedDevice)?.Id ?? Guid.Empty;
            return devices.All().Select(device =>
                new { device.Id, device.Name, device.Paired, device.LastSeen, Current = device.Id == current });
        }).WithSummary("List devices with access");

        pairing.MapPost("/codes", (PairingCodes codes, DeviceStore devices, HttpContext context) =>
        {
            Guid current = (context.Items[typeof(PairedDevice)] as PairedDevice)?.Id ?? Guid.Empty;
            return devices.IfHolds(current, codes.Issue) is { } code
                ? Results.Ok(new { code })
                : Results.Problem(statusCode: 401, title: "Pair this device to use HomeOS.");
        }).WithSummary("Create a code that pairs one more device");

        pairing.MapDelete("/devices/{id:guid}", (Guid id, DeviceStore devices, PairingCodes codes) =>
        {
            if (!devices.Remove(id, codes.Cancel)) return Results.NotFound();
            LogRemoved(logger);
            return Results.NoContent();
        }).WithSummary("Remove a device's access");
    }

    [LoggerMessage(EventId = 1101, Level = LogLevel.Information, Message = "HomeOS paired a device")]
    private static partial void LogPaired(ILogger logger);

    [LoggerMessage(EventId = 1102, Level = LogLevel.Information, Message = "HomeOS removed a device")]
    private static partial void LogRemoved(ILogger logger);
}
