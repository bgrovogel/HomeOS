using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using System.Net.Http.Json;
using System.Security.Cryptography;

namespace HomeOS.Tests;

[TestFixture]
public sealed class KeyRingTests
{
    private static readonly Uri Route = new("/api/v1/calendar/feeds", UriKind.Relative);
    private const string Secret = "synthetic-keyring-private-token";
    private static readonly object Request = new { provider = "Apple", owner = "Jordan", url = $"webcal://p01-caldav.icloud.com/published/2/{Secret}" };
    private const UnixFileMode OwnerOnly = UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute;

    private static UnixFileMode? ModeOf(string path) => OperatingSystem.IsWindows() ? null : File.GetUnixFileMode(path);

    private static async Task LinkAsync(IsolatedHost app)
    {
        using HttpClient client = app.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(Route, Request);
        Assert.That(created.StatusCode, Is.EqualTo(System.Net.HttpStatusCode.Created), "The synthetic provider link should be created.");
    }

    [Test]
    public async Task SavedLinksSurviveRestartWithPersistedKeyRing()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-ring-test-");
        string ring = Path.Combine(root.FullName, "keys");
        string database = Path.Combine(root.FullName, "data", "calendar.db");
        Directory.CreateDirectory(Path.GetDirectoryName(database)!);
        string household = Guid.NewGuid().ToString();
        using var first = new FeedHandlerStub();
        using var second = new FeedHandlerStub();
        try
        {
            await using (var app = new IsolatedHost("Local", database, household, first, keyRing: ring)) await LinkAsync(app);

            // Act
            await using var reopened = new IsolatedHost("Local", database, household, second, keyRing: ring);
            using HttpClient client = reopened.CreateClient();
            Uri address = await second.Contacted.Task.WaitAsync(TimeSpan.FromSeconds(5));
            string[] keyFiles = Directory.GetFiles(ring, "key-*.xml");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(address.Host, Is.EqualTo("p01-caldav.icloud.com"),
                    "A fresh host using the same key ring should decrypt the saved link and read the provider.");
                Assert.That(keyFiles, Is.Not.Empty, "The configured key ring directory should hold the persisted keys.");
            }
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task ContentRootChangesDoNotStrandSavedLinks()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-ring-test-");
        string ring = Path.Combine(root.FullName, "keys");
        string database = Path.Combine(root.FullName, "data", "calendar.db");
        Directory.CreateDirectory(Path.GetDirectoryName(database)!);
        string household = Guid.NewGuid().ToString();
        using var first = new FeedHandlerStub();
        using var second = new FeedHandlerStub();
        IApplicationDiscriminator before = Substitute.For<IApplicationDiscriminator>();
        before.Discriminator.Returns("C:/old/content/root");
        IApplicationDiscriminator after = Substitute.For<IApplicationDiscriminator>();
        after.Discriminator.Returns("D:/new/content/root");
        try
        {
            await using (var original = new IsolatedHost("Local", database, household, first, keyRing: ring))
            using (original.WithWebHostBuilder(builder => builder.ConfigureServices(services => services.AddSingleton(before))))
            {
                await LinkAsync(original);
            }

            // Act
            await using var moved = new IsolatedHost("Local", database, household, second, keyRing: ring);
            using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> relocated = moved.WithWebHostBuilder(builder => builder.ConfigureServices(services => services.AddSingleton(after)));
            using HttpClient client = relocated.CreateClient();
            Uri address = await second.Contacted.Task.WaitAsync(TimeSpan.FromSeconds(5));

            // Assert
            Assert.That(address.Host, Is.EqualTo("p01-caldav.icloud.com"),
                "A moved or republished app should still decrypt links because the application name is fixed.");
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task ApplicationNameIsHomeOsAndIsolatesOtherApplications()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-ring-test-");
        string ring = Path.Combine(root.FullName, "keys");
        string database = Path.Combine(root.FullName, "data", "calendar.db");
        Directory.CreateDirectory(Path.GetDirectoryName(database)!);
        IDataProtector named = DataProtectionProvider.Create(new DirectoryInfo(ring), options => options.SetApplicationName("HomeOS"))
            .CreateProtector("probe");
        IDataProtector other = DataProtectionProvider.Create(new DirectoryInfo(ring), options => options.SetApplicationName("OtherApp"))
            .CreateProtector("probe");
        string payload = named.Protect("synthetic-value");
        try
        {
            // Act
            await using var app = new IsolatedHost("Local", database, Guid.NewGuid().ToString(), keyRing: ring);
            using HttpClient client = app.CreateClient();
            IDataProtector host = app.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("probe");
            string restored = host.Unprotect(payload);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(restored, Is.EqualTo("synthetic-value"), "The host should use the fixed HomeOS application name.");
                Assert.That(() => other.Unprotect(payload), Throws.InstanceOf<CryptographicException>(),
                    "A different application name sharing the directory must not decrypt HomeOS data.");
            }
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task KeysAreProtectedByDpapiOnWindowsAndOwnerOnlyElsewhere()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-ring-test-");
        string ring = Path.Combine(root.FullName, "keys");
        string database = Path.Combine(root.FullName, "data", "calendar.db");
        Directory.CreateDirectory(Path.GetDirectoryName(database)!);
        try
        {
            // Act
            await using var app = new IsolatedHost("Local", database, Guid.NewGuid().ToString(), keyRing: ring) { Paired = false };
            using HttpClient client = app.CreateClient();
            app.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("probe").Protect("synthetic-value");
            string[] keyFiles = Directory.GetFiles(ring, "key-*.xml");
            string xml = keyFiles.Length == 0 ? string.Empty : await File.ReadAllTextAsync(keyFiles[0]);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(keyFiles, Has.Length.EqualTo(1), "The first protected value should persist one key.");
                Assert.That(xml.Contains("<encryptedKey", StringComparison.Ordinal), Is.EqualTo(OperatingSystem.IsWindows()),
                    "Windows keys should be encrypted at rest with DPAPI; other platforms store plain XML.");
                Assert.That(xml.Contains("<masterKey", StringComparison.Ordinal), Is.EqualTo(!OperatingSystem.IsWindows()),
                    "Only the platform without DPAPI should hold the master key in clear XML.");
                Assert.That(ModeOf(ring), Is.EqualTo(OperatingSystem.IsWindows() ? null : OwnerOnly),
                    "A Unix key ring directory should be readable by its owner only.");
            }
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task DevelopmentSamplesKeepKeysInMemory()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-ring-test-");
        string ring = Path.Combine(root.FullName, "keys");
        try
        {
            // Act
            await using var app = new IsolatedHost("Development", keyRing: ring);
            using HttpClient client = app.CreateClient();
            using HttpResponseMessage created = await client.PostAsJsonAsync(Route, new { provider = "Apple", owner = "Jordan", url = "webcal://p01-caldav.icloud.com/published/2/sample" });

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(created.StatusCode, Is.EqualTo(System.Net.HttpStatusCode.Created), "Sample links should still be accepted.");
                Assert.That(Directory.Exists(ring), Is.False, "The sample profile should not persist keys to disk.");
            }
        }
        finally { root.Delete(true); }
    }
}
