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
        string? server = HomeAssistantFixtures.Server, ILoggerProvider? logs = null)
    {
        root = new IsolatedHost(profile, database, household, keys: keys);
        Factory = root.WithWebHostBuilder(builder =>
        {
            if (server is not null) builder.UseSetting("HomeOS:HomeAssistant:Url", server);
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
