using HomeOS.Api;
using Microsoft.Extensions.Configuration;

namespace HomeOS.Tests;

[TestFixture]
public sealed class KeyRingResolutionTests
{
    private static readonly string Data = Path.Combine(Path.GetTempPath(), "homeos-resolution", "data");
    private static readonly string Database = Path.Combine(Data, "calendar.db");
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "homeos-resolution", "defaults");

    private static IConfiguration Settings(string profile, string? keyRing)
    {
        var values = new Dictionary<string, string?>
        {
            ["HomeOS:Profile"] = profile,
            ["HomeOS:Database"] = Database,
            ["HomeOS:Household"] = Guid.NewGuid().ToString(),
            ["HomeOS:KeyRing"] = keyRing,
        };
        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }

    [Test]
    public void ConfiguredDirectoryIsUsedAsIs()
    {
        // Arrange
        string configured = Path.Combine(Path.GetTempPath(), "homeos-resolution", "keys");

        // Act
        string resolved = KeyRing.Resolve(configured, Database, Root);

        // Assert
        Assert.That(resolved, Is.EqualTo(configured), "An absolute configured key ring directory should be honored.");
    }

    [Test]
    public void DefaultDirectoryLivesUnderTheUserDataFolderOutsideTheRepository()
    {
        // Arrange
        string repository = ConventionSources.FindRoot();

        // Act
        string resolved = KeyRing.Resolve(null, Database, Root);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(resolved, Is.EqualTo(Path.Combine(Root, "HomeOS", "DataProtection-Keys")),
                "The default should be a HomeOS folder beneath the supplied user data root.");
            Assert.That(resolved, Does.Not.StartWith(repository), "The default key ring must stay outside the repository.");
        }
    }

    [TestCase("keys")]
    [TestCase("..\\keys")]
    public void RelativeDirectoriesAreRejected(string configured)
    {
        // Act and Assert
        Assert.That(() => KeyRing.Resolve(configured, Database, Root), Throws.InvalidOperationException.With.Message.Contains("HomeOS:KeyRing"),
            "A relative key ring directory should be rejected with the setting name.");
    }

    [Test]
    public void DirectoryInsideTheDatabaseFolderIsRejected()
    {
        // Arrange
        string inside = Path.Combine(Data, "keys");

        // Act and Assert
        Assert.That(() => KeyRing.Resolve(inside, Database, Root), Throws.InvalidOperationException.With.Message.Contains("database"),
            "Keys must not travel with database backups.");
    }

    [Test]
    public void DatabaseFolderItselfIsRejected()
    {
        // Act and Assert
        Assert.That(() => KeyRing.Resolve(Data, Database, Root), Throws.InvalidOperationException.With.Message.Contains("database"),
            "Keys must not share the database folder.");
    }

    [Test]
    public void SiblingFolderWithSharedPrefixIsAllowed()
    {
        // Arrange
        string sibling = Data + "-keys";

        // Act
        string resolved = KeyRing.Resolve(sibling, Database, Root);

        // Assert
        Assert.That(resolved, Is.EqualTo(sibling), "A sibling whose name merely starts like the database folder is outside it.");
    }

    [Test]
    public void BlankDefaultRootRequiresExplicitSetting()
    {
        // Act and Assert
        Assert.That(() => KeyRing.Resolve(null, Database, string.Empty), Throws.InvalidOperationException.With.Message.Contains("HomeOS:KeyRing"),
            "A user without a profile folder must configure the directory.");
    }

    [TestCase("Local")]
    [TestCase("Hybrid")]
    public void DurableProfilesCarryTheResolvedKeyRing(string profile)
    {
        // Arrange
        string configured = Path.Combine(Path.GetTempPath(), "homeos-resolution", "keys");

        // Act
        HostingProfile loaded = HostingProfile.Load(Settings(profile, configured));

        // Assert
        Assert.That(loaded.KeyRingDirectory, Is.EqualTo(configured), "Durable profiles should expose the validated key ring directory.");
    }

    [TestCase("Development")]
    [TestCase("Cloud")]
    public void ProfilesWithoutDurableSecretsHaveNoKeyRing(string profile)
    {
        // Arrange
        IConfiguration settings = Settings(profile, Path.Combine(Path.GetTempPath(), "homeos-resolution", "keys"));

        // Act
        HostingProfile loaded = HostingProfile.Load(settings);

        // Assert
        Assert.That(loaded.KeyRingDirectory, Is.Empty, "Sample and cloud profiles should not persist a key ring.");
    }
}
