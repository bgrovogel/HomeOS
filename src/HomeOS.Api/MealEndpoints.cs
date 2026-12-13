using HomeOS.Api.Contracts;

namespace HomeOS.Api;

internal static class MealEndpoints
{
    internal static void Map(WebApplication app)
    {
        app.MapPost("/api/v1/household/cookbook/scale", MealBook.Scale)
            .WithSummary("Preview ingredient quantities for a serving count")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(2_000_000))
            .Produces<ScaleResponse>().ProducesProblem(StatusCodes.Status400BadRequest);
        RouteGroupBuilder cookbook = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/household/cookbook"));
        cookbook.MapGet("", (MealBook book, HttpContext context) => book.Read(context))
            .WithSummary("Read recipes, favorites and the dinner plan").Produces<CookbookResponse>();
        cookbook.MapPut("", (MealBook book, CookbookRequest? draft, HttpContext context) => book.Replace(draft, context))
            .WithSummary("Save the cookbook and optionally add groceries")
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(2_000_000))
            .Produces(StatusCodes.Status204NoContent).ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status412PreconditionFailed).Produces(StatusCodes.Status428PreconditionRequired);
        cookbook.MapGet("/suggestions", (MealBook book, string? start, string? current, HttpContext context) => book.Suggest(start, current, context))
            .WithSummary("Suggest dinners that are not already planned this week").Produces<SuggestionResponse>();
        cookbook.MapGet("/shopping", (MealBook book, string? start, HttpContext context) => book.Review(start, context))
            .WithSummary("Review scaled ingredients for seven dinners").Produces<ShoppingResponse>();
    }
}
