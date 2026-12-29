using HomeOS.Api;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace HomeOS.Tests;

[TestFixture]
public sealed class LoopbackBindingTests
{
    public static IEnumerable<TestCaseData> NonLoopbackSettings()
    {
        (string Key, string Value, string Reported)[] settings =
        [
            ("urls", "http://0.0.0.0:5187", "urls"), ("urls", "http://*:5187", "urls"), ("urls", "http://+:5187", "urls"),
            ("urls", "http://[::]:5187", "urls"), ("urls", "http://192.168.1.20:5187", "urls"),
            ("urls", "http://homeos.lan:5187", "urls"), ("urls", "http://127.0.0.1:5187;http://0.0.0.0:5188", "urls"),
            ("urls", "localhost:5187", "urls"), ("urls", "://localhost:5187", "urls"),
            ("HTTP_PORTS", "5187", "HTTP_PORTS"), ("HTTPS_PORTS", "5187", "HTTPS_PORTS"),
            ("Kestrel:Endpoints:Web:Url", "http://0.0.0.0:5187", "Kestrel:Endpoints"),
            ("AllowedHosts", "*", "AllowedHosts"), ("AllowedHosts", "localhost;homeos.lan", "AllowedHosts"),
            ("HomeOS:AllowedOrigins:0", "http://attacker.example", "HomeOS:AllowedOrigins"),
        ];
        foreach (string profile in new[] { "Local", "Hybrid" })
        {
            foreach ((string key, string value, string reported) in settings) yield return new TestCaseData(profile, key, value, reported);
        }
    }

    private static async Task<Exception?> StartAsync(string profile, string? key, string? value)
    {
        DirectoryInfo directory = Directory.CreateTempSubdirectory("homeos-bind-");
        try
        {
            await using var isolated = new IsolatedHost(profile, Path.Combine(directory.FullName, "test.db"), Guid.NewGuid().ToString());
            using WebApplicationFactory<Program> app = isolated.WithWebHostBuilder(builder =>
            {
                if (key is not null) builder.UseSetting(key, value);
            });
            try
            {
                using HttpClient client = app.CreateClient();
                return null;
            }
            catch (InvalidOperationException failure)
            {
                return failure;
            }
        }
        finally
        {
            directory.Delete(true);
        }
    }

    [TestCaseSource(nameof(NonLoopbackSettings))]
    public async Task NonLoopbackConfigurationFailsFastForLocalAndHybrid(string profile, string key, string value, string reported)
    {
        // Arrange
        // The profile and the offending setting are the only inputs.

        // Act
        Exception? failure = await StartAsync(profile, key, value);

        // Assert
        Assert.That(failure, Is.Not.Null.And.Message.Contains("loopback").And.Message.Contains(reported),
            "A household profile must refuse to start, naming the setting to fix, when it would be exposed beyond this computer.");
    }

    [TestCase("Local", "urls", "http://127.0.0.1:5187")]
    [TestCase("Local", "urls", "http://localhost:5187")]
    [TestCase("Local", "urls", "http://[::1]:5187")]
    [TestCase("Local", "urls", "http://127.0.0.1:5187;http://localhost:5188")]
    [TestCase("Local", "AllowedHosts", "localhost;127.0.0.1;[::1]")]
    [TestCase("Local", "HomeOS:AllowedOrigins:0", "http://127.0.0.1:4200")]
    [TestCase("Hybrid", "urls", "http://127.0.0.1:5187")]
    [TestCase("Hybrid", "Kestrel:Endpoints:Web:Url", "http://localhost:5187")]
    [TestCase("Local", null, null)]
    public async Task LoopbackConfigurationStartsForLocalAndHybrid(string profile, string? key, string? value)
    {
        // Arrange
        // The profile and the permitted setting are the only inputs.

        // Act
        Exception? failure = await StartAsync(profile, key, value);

        // Assert
        Assert.That(failure, Is.Null, "Loopback addresses are the supported way to run a household profile.");
    }

    private static async Task<Exception?> StartReportingAsync(string profile, params string[] addresses)
    {
        DirectoryInfo directory = Directory.CreateTempSubdirectory("homeos-bound-");
        try
        {
            await using var isolated = new IsolatedHost(profile, Path.Combine(directory.FullName, "test.db"), Guid.NewGuid().ToString());
            using WebApplicationFactory<Program> app = isolated.WithWebHostBuilder(builder =>
                builder.ConfigureTestServices(services =>
                    services.AddHostedService(provider => new AddressReporter(provider.GetRequiredService<IServer>(), addresses))));
            try
            {
                using HttpClient client = app.CreateClient();
                return null;
            }
            catch (InvalidOperationException failure)
            {
                return failure;
            }
        }
        finally
        {
            directory.Delete(true);
        }
    }

    [TestCase("Development", "http://0.0.0.0:5187")]
    [TestCase("Development", "http://[::]:5187")]
    [TestCase("Local", "http://0.0.0.0:5187")]
    [TestCase("Local", "http://[::]:5187")]
    [TestCase("Local", "http://192.168.1.20:5187")]
    [TestCase("Local", "http://127.0.0.1:5187", "http://0.0.0.0:5188")]
    [TestCase("Hybrid", "http://0.0.0.0:5187")]
    [TestCase("Hybrid", "http://[::]:5187", "http://localhost:5188")]
    public async Task ServerListeningBeyondLoopbackFailsStartupWhateverConfiguredIt(string profile, params string[] addresses)
    {
        // Arrange
        // The server reports what it bound, as it would after a code-based Listen call that no setting shows.

        // Act
        Exception? failure = await StartReportingAsync(profile, addresses);

        // Assert
        Assert.That(failure, Is.Not.Null.And.Message.Contains("loopback").And.Message.Contains("bound"),
            "A household profile must stop when the address the server actually listens on reaches beyond this computer.");
    }

    [TestCase("Development", "http://127.0.0.1:5187")]
    [TestCase("Local", "http://127.0.0.1:5187")]
    [TestCase("Local", "http://localhost:5187", "http://[::1]:5187")]
    [TestCase("Hybrid", "http://127.0.0.1:0")]
    [TestCase("Hybrid")]
    public async Task ServerListeningOnLoopbackOnlyStarts(string profile, params string[] addresses)
    {
        // Arrange
        // The server reports loopback addresses, or none when the host does not listen on a socket.

        // Act
        Exception? failure = await StartReportingAsync(profile, addresses);

        // Assert
        Assert.That(failure, Is.Null, "Loopback listening addresses are the supported way to run a household profile.");
    }

    [Test]
    public async Task RealKestrelBoundToEveryInterfaceByCodeIsRefused()
    {
        // Arrange
        WebApplicationBuilder builder = WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(server => server.ListenAnyIP(0));
        builder.Services.AddHostedService<BoundAddressGuard>();
        await using WebApplication app = builder.Build();

        // Act
        Exception? failure = null;
        try
        {
            await app.StartAsync();
        }
        catch (InvalidOperationException refused)
        {
            failure = refused;
        }
        finally
        {
            await app.StopAsync();
        }

        // Assert
        Assert.That(failure, Is.Not.Null.And.Message.Contains("bound"),
            "A real Kestrel server that a code-based Listen call exposed on every interface must be stopped by the guard.");
    }

    [Test]
    public async Task RealKestrelBoundToLoopbackByCodeStarts()
    {
        // Arrange
        WebApplicationBuilder builder = WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(server => server.Listen(System.Net.IPAddress.Loopback, 0));
        builder.Services.AddHostedService<BoundAddressGuard>();
        await using WebApplication app = builder.Build();

        // Act
        Task start = app.StartAsync();
        await start;
        await app.StopAsync();

        // Assert
        Assert.That(start.IsCompletedSuccessfully, Is.True, "A real Kestrel server on loopback should pass the guard.");
    }

    [TestCase("http://0.0.0.0:5187")]
    [TestCase("http://[::]:5187")]
    public async Task DevelopmentRefusesAConfiguredAddressBeyondLoopback(string address)
    {
        // Arrange
        await using var isolated = new IsolatedHost("Development");
        using WebApplicationFactory<Program> app = isolated.WithWebHostBuilder(builder =>
            builder.UseSetting("urls", address));

        // Act
        void Start() => app.CreateClient().Dispose();

        // Assert
        Assert.That(Start, Throws.InvalidOperationException.With.Message.Contains("loopback"),
            "Development has no authentication either, so it must not listen beyond this computer.");
    }

    [Test]
    public async Task CloudIgnoresTheBindingAddress()
    {
        // Arrange
        await using var isolated = new IsolatedHost("Cloud");
        using WebApplicationFactory<Program> app = isolated.WithWebHostBuilder(builder =>
            builder.UseSetting("urls", "http://0.0.0.0:5187"));

        // Act
        void Start() => app.CreateClient().Dispose();

        // Assert
        Assert.That(Start, Throws.Nothing,
            "Cloud has no household routes and keeps its documented behavior.");
    }
}
