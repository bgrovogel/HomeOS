namespace HomeOS.Api;

/// <summary>Registers the Home Assistant device module for household profiles.</summary>
internal static class HomeAssistantModule
{
    internal static void Add(IServiceCollection services, bool samples)
    {
        HttpMessageHandler handler = samples
            ? new SampleHomeAssistant()
            : new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, PooledConnectionLifetime = TimeSpan.FromMinutes(5) };
        services.AddSingleton(new HomeAssistantTransport(handler));
        services.AddSingleton<HomeAssistantLinkStore>();
        services.AddSingleton<HomeAssistantAccount>();
        services.AddSingleton<HomeAssistantMonitor>();
        services.AddHostedService(provider => provider.GetRequiredService<HomeAssistantMonitor>());
    }
}
