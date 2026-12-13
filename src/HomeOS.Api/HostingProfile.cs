using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace HomeOS.Api;

internal sealed record HostingProfile(string Name, Guid Household, string Connection)
{
    public bool Samples => Name == "Development";
    public bool Calendar => Name != "Cloud";

    public static HostingProfile Load(IConfiguration config)
    {
        string name = config["HomeOS:Profile"] ?? "Development";
        if (name == "Cloud") return new(name, Guid.Empty, string.Empty);
        if (name == "Development")
        {
            var id = Guid.NewGuid();
            return new(name, id, $"Data Source={id:N};Mode=Memory;Cache=Shared;Pooling=False");
        }

        string? path = config["HomeOS:Database"];
        if (name is not ("Local" or "Hybrid") || string.IsNullOrWhiteSpace(path)
            || !Path.IsPathFullyQualified(path) || !Guid.TryParse(config["HomeOS:Household"], out Guid household)
            || household == Guid.Empty)
        {
            throw new InvalidOperationException("HomeOS requires a supported profile, absolute database path and nonempty household GUID.");
        }

        var connection = new SqliteConnectionStringBuilder { DataSource = path, Pooling = false };
        return new(name, household, connection.ToString());
    }

    public void Configure(IServiceCollection services)
    {
        services.AddSingleton(this);
        if (!Calendar) return;
        if (Samples)
        {
            // A keeper connection keeps the isolated in-memory database alive across requests.
            services.AddSingleton(_ => new SqliteConnection(Connection));
        }
        services.AddDbContext<CalendarDatabase>(options => options.UseSqlite(Connection));
        services.AddScoped<CalendarAppointments>();
        services.AddScoped<ProfileCatalog>();
        services.AddScoped<ChoreAgenda>();
        services.AddScoped<ChoreLibrary>();
        services.AddScoped<RewardCatalog>();
        services.AddScoped<GroceryList>();
        services.AddScoped<MealBook>();
        services.AddScoped<ChoreLedger>();
        services.AddSingleton<HouseholdWriteGate>();
        services.AddSingleton(TimeProvider.System);
        services.AddDataProtection();
        if (Samples) services.AddSingleton<IFeedReader, SampleReader>();
        else
        {
            services.AddSingleton<HttpMessageHandler>(_ => new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                PooledConnectionLifetime = TimeSpan.FromMinutes(5)
            });
            services.AddSingleton<IFeedReader, ProviderReader>();
        }
        services.AddSingleton<Subscriptions>();
        services.AddHostedService(provider => provider.GetRequiredService<Subscriptions>());
        services.AddSingleton<CalendarFeed>();
        services.AddHostedService(provider => provider.GetRequiredService<CalendarFeed>());
    }

    public void Map(WebApplication app)
    {
        if (!Calendar)
        {
            app.MapGet("/api/v1/capabilities", () => new { profile = Name, calendar = false });
            return;
        }
        app.MapGet("/api/v1/capabilities", (CalendarDatabase calendar) =>
            new { profile = Name, calendar = true, owners = calendar.Owners() });
        if (Samples) app.Services.GetRequiredService<SqliteConnection>().Open();
        using IServiceScope scope = app.Services.CreateScope();
        CalendarDatabase seedStore = scope.ServiceProvider.GetRequiredService<CalendarDatabase>();
        using (var connection = new SqliteConnection(Connection))
        {
            connection.Open();
            Schema.Upgrade(connection);
        }
        if (Samples) seedStore.Seed();
        CalendarAppointments.Map(app);
        ProfileEndpoints.Map(app);
        ChoreEndpoints.Map(app);
        RewardEndpoints.Map(app);
        GroceryEndpoints.Map(app);
        MealEndpoints.Map(app);
        CommandEndpoints.Map(app);
        RouteGroupBuilder feeds = HouseholdWriteGate.SerializeWrites(app.MapGroup("/api/v1/calendar/feeds"));
        feeds.MapGet("", (CalendarFeed feed, Subscriptions subscriptions, CalendarDatabase store) =>
            feed.Status.Cast<object>().Concat(subscriptions.Status(store)));
        feeds.MapPost("", (LinkRequest body, CalendarDatabase store, Subscriptions subscriptions, CancellationToken token) =>
            subscriptions.AddAsync(body, store, token));
        feeds.MapDelete("/{id:guid}", (Guid id, CalendarDatabase store, Subscriptions subscriptions, CancellationToken token) =>
            subscriptions.RemoveAsync(id, store, token));
        app.MapGet("/api/v1/calendar/agenda", PreviewAgenda.Get);
    }
}
