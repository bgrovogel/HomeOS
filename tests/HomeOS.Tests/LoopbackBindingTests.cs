using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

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

    [TestCase("Development")]
    [TestCase("Cloud")]
    public async Task ProfilesWithoutHouseholdDataIgnoreTheBindingAddress(string profile)
    {
        // Arrange
        await using var isolated = new IsolatedHost(profile);
        using WebApplicationFactory<Program> app = isolated.WithWebHostBuilder(builder =>
            builder.UseSetting("urls", "http://0.0.0.0:5187"));

        // Act
        void Start() => app.CreateClient().Dispose();

        // Assert
        Assert.That(Start, Throws.Nothing,
            "Only profiles that hold household data refuse a non-loopback address; Development and Cloud keep their documented behavior.");
    }
}
