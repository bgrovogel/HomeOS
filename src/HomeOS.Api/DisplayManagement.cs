namespace HomeOS.Api;

/// <summary>Host operator controls. The cookie and media proof never confer management access.</summary>
internal static class DisplayManagement
{
    private const string Header = "X-HomeOS-Display-Manager";

    internal static void Map(RouteGroupBuilder routes)
    {
        routes.MapGet("/displays", List);
        routes.MapPut("/displays/{id:guid}", Edit).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(4096));
        routes.MapDelete("/displays/{id:guid}", Remove);
    }

    private static bool Authorized(HttpContext context, CameraPilotAccess access) =>
        CameraPilotEndpoints.BrowserOrigin(context, write: !HttpMethods.IsGet(context.Request.Method)) is not null &&
        access.Manages(context.Request.Headers[Header]);

    private static IResult List(HttpContext context, CameraPilotAccess access, CameraPilotRelay relay, DisplayInventory inventory)
    {
        if (!Authorized(context, access)) return Results.Unauthorized();
        Guid? current = CameraPilotEndpoints.Viewer(context, access)?.Id;
        string[] keys = inventory.Keys;
        var displays = access.List().Select(item => new
        {
            item.Id,
            item.Version,
            item.Name,
            item.Trusted,
            here = item.Id == current,
            cameras = item.Cameras.Intersect(keys, StringComparer.Ordinal).ToArray(),
        }).ToArray();
        return Results.Ok(new { cameras = relay.Choices(), displays });
    }

    private static IResult Edit(Guid id, DisplayEdit edit, HttpContext context, CameraPilotAccess access,
        CameraPilotRelay relay, DisplayInventory inventory)
    {
        if (!Authorized(context, access)) return Results.Unauthorized();
        string? name = edit.Name?.Trim();
        if (name is not { Length: >= 1 and <= 48 } || name.Any(char.IsControl) || edit.Cameras is null ||
            edit.Cameras.Except(inventory.Keys, StringComparer.Ordinal).Any()) return Results.BadRequest();
        CameraDisplay? current = access.List().SingleOrDefault(item => item.Id == id);
        if (current is null) return Results.NotFound();
        CameraDisplay replacement = current with
        {
            Name = name,
            Cameras = edit.Cameras.Distinct(StringComparer.Ordinal).ToArray(),
            Version = Guid.NewGuid(),
        };
        return Apply(access, relay, id, edit.Version, replacement);
    }

    private static IResult Remove(Guid id, HttpContext context, CameraPilotAccess access, CameraPilotRelay relay)
    {
        if (!Authorized(context, access)) return Results.Unauthorized();
        string match = context.Request.Headers.IfMatch.ToString();
        if (!Guid.TryParseExact(match.Trim('"'), "D", out Guid version) || match != $"\"{version}\"") return Results.BadRequest();
        return Apply(access, relay, id, version, null);
    }

    private static IResult Apply(CameraPilotAccess access, CameraPilotRelay relay, Guid id, Guid version, CameraDisplay? replacement)
    {
        if (!access.Change(id, version, replacement)) return Results.Conflict();
        relay.StopDisplay(version);
        return Results.NoContent();
    }
}
