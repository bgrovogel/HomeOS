using HomeOS.Core;
using System.Globalization;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(server => server.AddServerHeader = false);
builder.Services.AddSingleton<HomeOS.Api.PreviewAppointments>();
var app = builder.Build();
HomeOS.Api.PreviewAppointments.Map(app);
app.MapGet("/api/v1/calendar/window", (string? day) =>
{
    if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var date) || CalendarWindow.Around(date) is not { } window)
    {
        return Results.Problem(statusCode: 400, title: "Choose a valid calendar date within the supported range.");
    }

    return Results.Ok(window);
});
app.MapGet("/api/v1/calendar/agenda", HomeOS.Api.PreviewAgenda.Get);
app.Run();

public partial class Program;
