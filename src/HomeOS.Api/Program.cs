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

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(server => server.AddServerHeader = false);
var profile = HomeOS.Api.HostingProfile.Load(builder.Configuration);
profile.Configure(builder.Services);
var app = builder.Build();
profile.Map(app);
app.MapGet("/api/v1/calendar/window", (string? day) =>
{
    if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var date) || CalendarWindow.Around(date) is not { } window)
    {
        return Results.Problem(statusCode: 400, title: "Choose a valid calendar date within the supported range.");
    }

    return Results.Ok(window);
});

app.Run();

/// <summary>Entry point for the HomeOS API and its in-process test host.</summary>
public partial class Program;
