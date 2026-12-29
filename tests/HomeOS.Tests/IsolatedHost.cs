using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace HomeOS.Tests;

internal sealed class IsolatedHost(string profile = "Development", string? database = null, string? household = null, HttpMessageHandler? handler = null, IDataProtectionProvider? keys = null, string? keyRing = null)
    : WebApplicationFactory<Program>
{
    private readonly string ring = keyRing ?? Path.Combine(Path.GetTempPath(), "homeos-ring-" + Guid.NewGuid().ToString("N"));

    private readonly EphemeralDataProtectionProvider ephemeral = new();

    private static readonly int[] Ports = [80, 5187, 5488];

    /// <summary>Whether clients of a household profile carry a paired device, as an approved browser would.</summary>
    public bool Paired { get; init; } = true;

    protected override void ConfigureClient(HttpClient client)
    {
        base.ConfigureClient(client);
        if (!Paired || profile is not ("Local" or "Hybrid") || !Guid.TryParse(household, out Guid id)) return;
        string secret = Pair(id);
        // The cookie is named for the port in the Host header; these are the ports the tests address.
        client.DefaultRequestHeaders.Add("Cookie", string.Join("; ", Ports.Select(port => $"homeos_device_{port}={secret}")));
    }

    private string Pair(Guid id)
    {
        ServiceCollection services = new();
        // Matches the keys the host itself will use: the named provider, the persisted ring or this host's own.
        if (keys is null && keyRing is not null) HomeOS.Api.KeyRing.Add(services, ring);
        else services.AddSingleton<IDataProtectionProvider>(keys ?? ephemeral);
        using ServiceProvider built = services.BuildServiceProvider();
        return new HomeOS.Api.DeviceStore(new HomeOS.Api.HostingProfile(profile, id, "", ring), built.GetRequiredService<IDataProtectionProvider>(), TimeProvider.System)
            .Add("Test browser");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureServices(services =>
        {
            // Only hosts that name a key ring directory exercise the real persisted Data Protection stack.
            if (keys is not null || keyRing is null)
                services.AddSingleton<IDataProtectionProvider>(keys ?? ephemeral);
            if (handler != null) services.AddSingleton(handler);
        });
        builder.UseSetting("HomeOS:Profile", profile);
        builder.UseSetting("HomeOS:Database", database ?? string.Empty);
        builder.UseSetting("HomeOS:Household", household ?? string.Empty);
        builder.UseSetting("HomeOS:KeyRing", ring);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && keyRing is null && Directory.Exists(ring)) Directory.Delete(ring, true);
    }
}
