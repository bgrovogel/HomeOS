namespace HomeOS.Api;

internal static class ProfileEndpoints
{
    private const string Collection = "/api/v1/household/profiles";

    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder profiles = app.MapGroup(Collection);
        profiles.MapGet("", (ProfileCatalog catalog) => catalog.List())
            .WithSummary("List the household profiles");
        profiles.MapGet("/{id}", (string id, ProfileCatalog catalog) => catalog.List().FirstOrDefault(profile => profile.Id == id) is { } member
            ? Results.Ok(member) : Results.NotFound());
        profiles.MapPost("", Add).WithSummary("Add a household profile")
            .Produces<ProfileSummary>(201).ProducesProblem(400).ProducesProblem(409);
    }

    private static IResult Add(ProfileNameRequest body, ProfileCatalog catalog)
    {
        string name = body.Name?.Trim() ?? "";
        if (name.Length is 0 or > 35 || name.Any(char.IsControl) || ProfileCatalog.Reserved(name))
            return Results.Problem(statusCode: 400, title: "Choose a profile name between 1 and 35 characters.");
        ProfileSummary? member = catalog.Add(name);
        return member is null
            ? Results.Problem(statusCode: 409, title: "That profile name is already in use.")
            : Results.Created($"{Collection}/{member.Id}", member);
    }
}
