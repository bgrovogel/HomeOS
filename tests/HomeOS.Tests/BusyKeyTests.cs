using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;

namespace HomeOS.Tests;

[TestFixture]
public sealed class BusyKeyTests
{
    [Test]
    public async Task AKeyFileThatIsBusyIsRetriedRatherThanCalledLost()
    {
        // Arrange
        var keys = new BusyKeys();
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-busy-key-");
        string database = Path.Combine(folder.FullName, "pilot.db");
        string household = Guid.NewGuid().ToString();
        var fake = new FakeHomeAssistant();
        try
        {
            await using (var first = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage linked = await HomeAssistantApiTests.LinkTokenAsync(client);
                linked.EnsureSuccessStatusCode();
            }
            keys.Busy = true;

            // Act
            await using var second = new HomeAssistantHost(fake, profile: "Local", database: database, household: household, keys: keys);
            using HttpClient restarted = second.CreateClient();
            JsonElement snapshot = await HomeAssistantApiTests.AwaitStatusAsync(restarted, "stale");

            // Assert
            Assert.That(snapshot.GetProperty("status").GetString(), Is.EqualTo("stale"),
                "A locked key file clears by itself, so nobody should be told to reconnect.");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            folder.Delete(true);
        }
    }

    /// <summary>Only the Home Assistant link is affected, so the test client can still sign in.</summary>
    private sealed class BusyKeys : IDataProtectionProvider
    {
        private readonly EphemeralDataProtectionProvider inner = new();

        internal bool Busy { get; set; }

        public IDataProtector CreateProtector(string purpose) => purpose.StartsWith("HomeOS.HA.", StringComparison.Ordinal)
            ? new LinkProtector(this, inner.CreateProtector(purpose))
            : inner.CreateProtector(purpose);

        private sealed class LinkProtector(BusyKeys keys, IDataProtector link) : IDataProtector
        {
            public IDataProtector CreateProtector(string purpose) => new LinkProtector(keys, link.CreateProtector(purpose));

            public byte[] Protect(byte[] plaintext) => link.Protect(plaintext);

            public byte[] Unprotect(byte[] protectedData) => keys.Busy
                ? throw new CryptographicException("The key ring could not be read.", new IOException("The file is in use."))
                : link.Unprotect(protectedData);
        }
    }
}
