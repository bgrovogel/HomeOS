namespace HomeOS.Api;

internal static class GroceryEndpoints
{
    internal static void Map(WebApplication app)
    {
        RouteGroupBuilder groceries = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/groceries"));
        groceries.MapGet("", (GroceryList list, HttpContext context) => list.Read(context.Response))
            .WithSummary("Read the shared grocery list").Produces<GroceryItem[]>();
        groceries.MapPut("", (GroceryList list, GroceryItem?[] items, HttpContext context) => list.Replace(items, context))
            .WithSummary("Save groceries against the current version")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(2_000_000))
            .Produces(204).ProducesProblem(400).Produces(412).Produces(428);
        groceries.MapPost("/additions", (GroceryList list, GroceryAddition? addition, HttpContext context) => list.Add(addition, context))
            .WithSummary("Add named groceries against the current version")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(256_000))
            .Produces(204).ProducesProblem(400).Produces(412).Produces(428);
    }
}
