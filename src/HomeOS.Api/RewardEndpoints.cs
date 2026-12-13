namespace HomeOS.Api;

internal static class RewardEndpoints
{
    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder rewards = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/rewards"));
        rewards.MapGet("", (RewardCatalog catalog, string? owner) => catalog.Board(owner ?? "Family") is { } board
            ? Results.Ok(board) : Results.Problem(statusCode: 400, title: "Choose a household profile."))
            .WithSummary("Read the reward catalog, balance and points history").Produces<RewardPanel>();
        rewards.MapGet("/{id}", (RewardCatalog catalog, string id) => catalog.Board("Family")?.Rewards.FirstOrDefault(offer => offer.Id == id) is { } reward
            ? Results.Ok(reward) : Results.NotFound());
        rewards.MapPost("", (RewardCatalog catalog, RewardDraft draft) => catalog.Change(null, draft)).WithSummary("Add a reward");
        rewards.MapPut("/{id}", (RewardCatalog catalog, string id, RewardDraft draft) => catalog.Change(id, draft)).WithSummary("Edit a reward");
        rewards.MapDelete("/{id}", (RewardCatalog catalog, string id) => catalog.Change(id, null)).WithSummary("Remove a reward");
        rewards.MapPost("/{id}/redeem", (RewardCatalog catalog, string id, RewardRedemption request) => catalog.Redeem(id, request.Person))
            .WithSummary("Redeem a reward using household points");
        rewards.MapDelete("/history/{id}", (RewardCatalog catalog, string id) => catalog.Refund(id) ? Results.NoContent() : Results.NotFound())
            .WithSummary("Undo a reward redemption and refund the original cost");
    }
}
