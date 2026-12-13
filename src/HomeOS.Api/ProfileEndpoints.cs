namespace HomeOS.Api;

internal static class ProfileEndpoints
{
    private const string Collection = "/api/v1/household/profiles";

    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder profiles = HouseholdWriteGate.SerializeWrites(app.MapGroup(Collection));
        profiles.MapGet("", (ProfileCatalog catalog) => catalog.List())
            .WithSummary("List the household profiles");
        profiles.MapGet("/{id}", (string id, ProfileCatalog catalog) => catalog.List().FirstOrDefault(profile => profile.Id == id) is { } member
            ? Results.Ok(member) : Results.NotFound());
        profiles.MapPut("/{id}", Rename).WithSummary("Rename a household profile");
        profiles.MapDelete("/{id}", (string id, ProfileCatalog catalog) => ChangeResult(catalog.ChangeName(id, null)))
            .WithSummary("Remove a household profile and transfer their records to Family");
        profiles.MapGet("/{id}/photo", GetPhoto).WithSummary("Read a household profile photo");
        profiles.MapPut("/{id}/photo", PutPhoto).WithSummary("Set or clear a household profile photo")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(200_000))
            .Produces(204).ProducesProblem(400).Produces(404);
        profiles.MapPost("", Add).WithSummary("Add a household profile")
            .Produces<ProfileSummary>(201).ProducesProblem(400).ProducesProblem(409);
    }

    private static IResult GetPhoto(string id, ProfileCatalog catalog, HttpContext context)
    {
        byte[]? image = catalog.Photo(id);
        if (image is null) return Results.NotFound();
        context.Response.Headers.CacheControl = "no-store";
        return Results.Bytes(image, "image/jpeg");
    }

    private static IResult PutPhoto(string id, ProfilePhotoRequest body, ProfileCatalog catalog)
    {
        if (body.Photo is not null && ProfilePhoto.Decode(body.Photo) is null)
            return Results.Problem(statusCode: 400, title: "Choose a JPEG profile photo within the supported size.");
        return catalog.SetPhoto(id, body.Photo) ? Results.NoContent() : Results.NotFound();
    }

    private static IResult Rename(string id, ProfileNameRequest body, ProfileCatalog catalog) =>
        ValidName(body) is { } name ? ChangeResult(catalog.ChangeName(id, name)) : InvalidName();

    private static IResult ChangeResult(ProfileChange change) => change switch
    {
        ProfileChange.Saved => Results.NoContent(),
        ProfileChange.Missing => Results.NotFound(),
        ProfileChange.Protected => Results.Problem(statusCode: 409, title: "The built-in Family profile cannot be renamed or removed."),
        _ => Results.Problem(statusCode: 409, title: "That profile name is already in use."),
    };

    private static string? ValidName(ProfileNameRequest body)
    {
        string name = body.Name?.Trim() ?? "";
        return name.Length is > 0 and <= 35 && !name.Any(char.IsControl) && !ProfileCatalog.Reserved(name) ? name : null;
    }

    private static IResult InvalidName() => Results.Problem(statusCode: 400, title: "Choose a profile name between 1 and 35 characters.");

    private static IResult Add(ProfileNameRequest body, ProfileCatalog catalog)
    {
        if (ValidName(body) is not { } name) return InvalidName();
        ProfileSummary? member = catalog.Add(name);
        return member is null
            ? Results.Problem(statusCode: 409, title: "That profile name is already in use.")
            : Results.Created($"{Collection}/{member.Id}", member);
    }
}
