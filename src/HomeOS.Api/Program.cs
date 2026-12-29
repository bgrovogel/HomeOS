using HomeOS.Core;
using System.Globalization;

if (args is ["stage-household", var input, var output, var household])
{
    HomeOS.Api.HouseholdSections.Stage(Path.GetFullPath(input), Path.GetFullPath(output), Guid.Parse(household));
    return;
}

if (args is ["restore-copy", var source, var destination])
{
    HomeOS.Api.Schema.RestoreCopy(Path.GetFullPath(source), Path.GetFullPath(destination));
    return;
}

if (args is [var command, .. var settings] && HomeOS.Api.PairingCommands.Known(command))
{
    ConfigurationManager configuration = WebApplication.CreateBuilder(settings).Configuration;
    Environment.ExitCode = HomeOS.Api.PairingCommands.Run(command, configuration, Console.Out);
    return;
}

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(server => server.AddServerHeader = false);
var profile = HomeOS.Api.HostingProfile.Load(builder.Configuration);
if (profile.ListensOnLoopbackOnly) HomeOS.Api.LoopbackBinding.Require(builder.Configuration);
profile.Configure(builder.Services);
bool documentPreview = builder.Environment.IsDevelopment() && profile.Samples;
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
builder.Services.AddMetrics();
if (documentPreview)
{
    builder.Services.AddOpenApi();
}

WebApplication app = builder.Build();
app.UseRouting();
app.Use(async (context, next) =>
{
    Microsoft.AspNetCore.Http.Metadata.IRequestSizeLimitMetadata? limit = context.GetEndpoint()?.Metadata.GetMetadata<Microsoft.AspNetCore.Http.Metadata.IRequestSizeLimitMetadata>();
    if (limit?.MaxRequestBodySize is long bytes)
    {
        if (context.Request.ContentLength > bytes)
        {
            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            return;
        }

        Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature? feature = context.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false }) feature.MaxRequestBodySize = bytes;
    }

    await next(context);
});
app.UseMiddleware<HomeOS.Api.RequestTelemetry>();
app.UseMiddleware<HomeOS.Api.RequestOriginGuard>(HomeOS.Api.OriginPolicy.From(builder.Configuration, profile.LoopbackOnly));
if (profile.RequiresPairing) app.UseMiddleware<HomeOS.Api.PairedDeviceGuard>();
if (documentPreview)
{
    app.MapOpenApi();
    app.UseSwaggerUI(options => options.SwaggerEndpoint("/openapi/v1.json", "HomeOS v1"));
}

profile.Map(app);
app.MapGet("/api/v1/calendar/window", (string? day) =>
{
    if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out DateOnly date) || CalendarWindow.Around(date) is not { } window)
    {
        return Results.Problem(statusCode: 400, title: "Choose a valid calendar date within the supported range.");
    }

    return Results.Ok(window);
})
    .WithSummary("Preview the calendar import window")
    .Produces<CalendarWindow>()
    .ProducesProblem(StatusCodes.Status400BadRequest);

app.Run();

/// <summary>Entry point for the HomeOS API and its in-process test host.</summary>
public partial class Program;
