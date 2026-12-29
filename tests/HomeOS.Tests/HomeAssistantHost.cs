using HomeOS.Api;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace HomeOS.Tests;

// An isolated API host whose Home Assistant transport, clock and logs are synthetic.
internal sealed class HomeAssistantHost : IAsyncDisposable
{
    private readonly IsolatedHost root;

    public HomeAssistantHost(HttpMessageHandler transport, TimeProvider? clock = null, string profile = "Development",
        string? database = null, string? household = null, IDataProtectionProvider? keys = null,
        string? server = HomeAssistantFixtures.Server, ILoggerProvider? logs = null, bool? manualToken = true)
    {
        root = new IsolatedHost(profile, database, household, keys: keys);
        Factory = root.WithWebHostBuilder(builder =>
        {
            if (server is not null) builder.UseSetting("HomeOS:HomeAssistant:Url", server);
            if (manualToken is { } allowed) builder.UseSetting("HomeOS:HomeAssistant:AllowManualToken", allowed.ToString());
            // The dashboard origins the S-M1 guard accepts, plus two non-loopback shapes the endpoint itself must still refuse.
            string[] origins = profile == "Local"
                ? ["http://127.0.0.1:5288", "http://localhost:5288"]
                : ["http://127.0.0.1:5288", "http://localhost:5288", "http://homeos.example:5288", "https://127.0.0.1:5288"];
            for (int index = 0; index < origins.Length; index++) builder.UseSetting($"HomeOS:AllowedOrigins:{index}", origins[index]);
            builder.ConfigureServices(services =>
            {
                services.AddSingleton(new HomeAssistantTransport(transport));
                if (clock is not null) services.AddSingleton(clock);
                if (logs is not null) services.AddLogging(logging => logging.AddProvider(logs).SetMinimumLevel(LogLevel.Debug));
            });
        });
    }

    public WebApplicationFactory<Program> Factory { get; }

    public HttpClient CreateClient() => Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    public async ValueTask DisposeAsync()
    {
        await Factory.DisposeAsync();
        await root.DisposeAsync();
    }
}
