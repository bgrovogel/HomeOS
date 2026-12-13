using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace HomeOS.Tests;

internal sealed class IsolatedHost(string profile = "Development", string? database = null, string? household = null)
    : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("HomeOS:Profile", profile);
        builder.UseSetting("HomeOS:Database", database ?? string.Empty);
        builder.UseSetting("HomeOS:Household", household ?? string.Empty);
    }
}
