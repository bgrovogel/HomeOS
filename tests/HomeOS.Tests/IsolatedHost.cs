using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace HomeOS.Tests;

internal sealed class IsolatedHost(string profile = "Development", string? database = null, string? household = null, HttpMessageHandler? handler = null, IDataProtectionProvider? keys = null, string? keyRing = null)
    : WebApplicationFactory<Program>
{
    private readonly string ring = keyRing ?? Path.Combine(Path.GetTempPath(), "homeos-ring-" + Guid.NewGuid().ToString("N"));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureServices(services =>
        {
            // Only hosts that name a key ring directory exercise the real persisted Data Protection stack.
            if (keys is not null || keyRing is null)
                services.AddSingleton<IDataProtectionProvider>(keys ?? new EphemeralDataProtectionProvider());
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
