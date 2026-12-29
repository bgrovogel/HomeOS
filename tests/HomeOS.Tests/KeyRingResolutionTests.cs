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

    private static DirectoryInfo Scratch() => Directory.CreateTempSubdirectory("homeos-ring-guard-");

    [TestCase(false)]
    [TestCase(true)]
    public void DirectoryInsideAGitWorkingTreeIsRejected(bool worktreeFile)
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        try
        {
            string checkout = Path.Combine(scratch.FullName, "checkout");
            Directory.CreateDirectory(checkout);
            if (worktreeFile) File.WriteAllText(Path.Combine(checkout, ".git"), "gitdir: elsewhere");
            else Directory.CreateDirectory(Path.Combine(checkout, ".git"));
            string inside = Path.Combine(checkout, "deep", "keys");

            // Act and Assert
            Assert.That(() => KeyRing.Resolve(inside, Database, Root), Throws.InvalidOperationException.With.Message.Contains("repository"),
                "Keys inside a Git working tree could be committed or pushed.");
        }
        finally
        {
            scratch.Delete(true);
        }
    }

    [Test]
    public void DirectoryThatIsASymbolicLinkIsRejected()
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        try
        {
            string real = Directory.CreateDirectory(Path.Combine(scratch.FullName, "real")).FullName;
            string link = Path.Combine(scratch.FullName, "link");
            if (!TryLink(link, real)) Assert.Ignore("This account cannot create symbolic links here.");

            // Act and Assert
            Assert.That(() => KeyRing.Resolve(link, Database, Root), Throws.InvalidOperationException.With.Message.Contains("symbolic link"),
                "A symbolic link could point the key ring into a folder that backups or sync agents read.");
        }
        finally
        {
            scratch.Delete(true);
        }
    }

    [Test]
    public void DirectoryBelowASymbolicLinkIsRejected()
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        try
        {
            string real = Directory.CreateDirectory(Path.Combine(scratch.FullName, "real")).FullName;
            string link = Path.Combine(scratch.FullName, "link");
            if (!TryLink(link, real)) Assert.Ignore("This account cannot create symbolic links here.");
            string below = Path.Combine(link, "keys", "ring");

            // Act and Assert
            Assert.That(() => KeyRing.Resolve(below, Database, Root), Throws.InvalidOperationException.With.Message.Contains("symbolic link"),
                "A link anywhere in the path redirects the keys, including parents of a directory that does not exist yet.");
        }
        finally
        {
            scratch.Delete(true);
        }
    }

    [Test]
    public void LinkToATargetThatDoesNotExistYetIsRejected()
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        string link = Path.Combine(scratch.FullName, "link");
        try
        {
            try { File.CreateSymbolicLink(link, Path.Combine(scratch.FullName, "not-yet")); }
            catch (Exception failure) when (failure is UnauthorizedAccessException or IOException or PlatformNotSupportedException)
            {
                Assert.Ignore("This account cannot create symbolic links here.");
            }

            // Act and Assert
            Assert.That(() => KeyRing.Resolve(Path.Combine(link, "ring"), Database, Root), Throws.InvalidOperationException.With.Message.Contains("symbolic link"),
                "A link that is waiting for its target can send the keys anywhere later.");
        }
        finally
        {
            File.Delete(link);
            scratch.Delete(true);
        }
    }

    [Test]
    public void ATrailingSeparatorIsDroppedBeforeLinksAreChecked()
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        try
        {
            string ring = Path.Combine(scratch.FullName, "keys");

            // Act
            string resolved = KeyRing.Resolve(ring + Path.DirectorySeparatorChar, Database, Root);

            // Assert
            Assert.That(resolved, Is.EqualTo(ring), "On Linux a link written with a trailing slash reads as the folder it points to.");
        }
        finally
        {
            scratch.Delete(true);
        }
    }

    [Test]
    public void OrdinaryDirectoryOutsideAnyRepositoryIsAccepted()
    {
        // Arrange
        DirectoryInfo scratch = Scratch();
        try
        {
            string ring = Path.Combine(scratch.FullName, "keys");

            // Act
            string resolved = KeyRing.Resolve(ring, Database, Root);

            // Assert
            Assert.That(resolved, Is.EqualTo(ring), "A plain directory outside Git and without links is the supported setup.");
        }
        finally
        {
            scratch.Delete(true);
        }
    }

    private static bool TryLink(string link, string target)
    {
        try
        {
            Directory.CreateSymbolicLink(link, target);
            return true;
        }
        catch (Exception failure) when (failure is UnauthorizedAccessException or IOException or PlatformNotSupportedException)
        {
            return false;
        }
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
