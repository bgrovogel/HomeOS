using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace HomeOS.Api;

internal sealed record HostingProfile(string Name, Guid Household, string Connection, string KeyRingDirectory = "")
{
    public bool Samples => Name == "Development";
    public bool Calendar => Name != "Cloud";
    /// <summary>Household profiles have no authentication, so they must stay reachable from this computer only.</summary>
    public bool LoopbackOnly => Name is "Local" or "Hybrid";
    /// <summary>Development serves the same unauthenticated routes, so it may not listen beyond this computer either.</summary>
    public bool ListensOnLoopbackOnly => Name != "Cloud";

    /// <summary>Profiles holding real household data admit only paired devices. The sample preview does not.</summary>
    public bool RequiresPairing => LoopbackOnly;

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
        string keyRing = KeyRing.Resolve(config["HomeOS:KeyRing"], path, Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
        return new(name, household, connection.ToString(), keyRing);
    }

    public void Configure(IServiceCollection services)
    {
        services.AddSingleton(this);
        // Checks the addresses the server bound once startup has finished, whatever configuration or code chose them.
        if (ListensOnLoopbackOnly) services.AddHostedService<BoundAddressGuard>();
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
        AddProtection(services);
        if (RequiresPairing) AddPairing(services);
        AddFeedReader(services);
        services.AddSingleton<Subscriptions>();
        services.AddHostedService(provider => provider.GetRequiredService<Subscriptions>());
        services.AddSingleton<CalendarFeed>();
        services.AddHostedService(provider => provider.GetRequiredService<CalendarFeed>());
        HomeAssistantModule.Add(services, Samples);
        if (Name == "Local")
        {
            services.AddSingleton<DisplayInventory>();
            services.AddSingleton<TrustedCameraDisplays>();
            services.AddSingleton<CameraPilotAccess>();
            services.AddSingleton<HomeAssistantCameraStream>();
            services.AddSingleton<CameraPilotRelay>();
        }
    }

    private static void MapPairing(WebApplication app)
    {
        // The recovery commands look for this list to tell this hub's folder from a wrong one.
        app.Services.GetRequiredService<DeviceStore>().Prepare();
        PairingEndpoints.Map(app);
    }

    private static void AddPairing(IServiceCollection services)
    {
        services.AddSingleton<DeviceStore>();
        services.AddSingleton<PairingCodes>();
    }

    private void AddFeedReader(IServiceCollection services)
    {
        if (Samples)
        {
            services.AddSingleton<IFeedReader, SampleReader>();
            return;
        }
        services.AddSingleton<HttpMessageHandler>(_ => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5)
        });
        services.AddSingleton<IFeedReader, ProviderReader>();
    }

    private void AddProtection(IServiceCollection services)
    {
        // Sample data never holds real links, so its keys stay in memory.
        if (Samples) services.AddSingleton<IDataProtectionProvider>(_ => new EphemeralDataProtectionProvider());
        else KeyRing.Add(services, KeyRingDirectory);
    }

    public void Map(WebApplication app)
    {
        app.MapGet("/api/v1/health", () => new { status = "ok", profile = Name }).WithSummary("Report that HomeOS is running");
        if (!Calendar)
        {
            app.MapGet("/api/v1/capabilities", () => new { profile = Name, calendar = false });
            return;
        }
        if (RequiresPairing) MapPairing(app);
        bool cameraPilot = Name == "Local" && app.Services.GetRequiredService<CameraPilotAccess>().Enabled;
        if (cameraPilot)
            app.MapGet("/api/v1/capabilities", (CalendarDatabase calendar) =>
                new { profile = Name, calendar = true, owners = calendar.Owners(), cameraPilot = true });
        else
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
        DashboardLayoutEndpoints.Map(app);
        ChoreEndpoints.Map(app);
        RewardEndpoints.Map(app);
        GroceryEndpoints.Map(app);
        MealEndpoints.Map(app);
        CommandEndpoints.Map(app);
        HomeAssistantEndpoints.Map(app);
        if (cameraPilot) CameraPilotEndpoints.Map(app);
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
