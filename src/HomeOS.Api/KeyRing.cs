using Microsoft.AspNetCore.DataProtection;

namespace HomeOS.Api;

/// <summary>Persists the Data Protection key ring that guards saved calendar links and future provider tokens.</summary>
internal static class KeyRing
{
    internal const string ApplicationName = "HomeOS";
    private const string Setting = "HomeOS:KeyRing";
    private const UnixFileMode OwnerOnly = UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute;

    internal static string Resolve(string? configured, string database, string defaultRoot)
    {
        if (string.IsNullOrWhiteSpace(configured) && string.IsNullOrWhiteSpace(defaultRoot))
        {
            throw new InvalidOperationException($"This account has no user data folder, so set {Setting} to an absolute directory.");
        }

        string directory = string.IsNullOrWhiteSpace(configured)
            ? Path.Combine(defaultRoot, "HomeOS", "DataProtection-Keys")
            : configured;
        if (!Path.IsPathFullyQualified(directory))
        {
            throw new InvalidOperationException($"{Setting} must be an absolute directory.");
        }

        // On Unix a link written with a trailing separator reads as its target, so the separator goes first.
        directory = Path.TrimEndingDirectorySeparator(Path.GetFullPath(directory));
        if (IsInside(Path.GetFullPath(Path.Combine(database, "..")), directory))
        {
            throw new InvalidOperationException($"{Setting} must be outside the database folder so backups do not carry the keys.");
        }

        if (InsideRepository(directory))
        {
            throw new InvalidOperationException($"{Setting} must be outside any Git repository so the keys cannot be committed.");
        }

        if (UsesSymbolicLink(directory))
        {
            throw new InvalidOperationException($"{Setting} must not be or sit below a symbolic link or junction, so the keys stay where they appear to be.");
        }

        return directory;
    }

    internal static void Add(IServiceCollection services, string directory)
    {
        Directory.CreateDirectory(directory);
        IDataProtectionBuilder keys = services.AddDataProtection()
            .SetApplicationName(ApplicationName)
            .PersistKeysToFileSystem(new DirectoryInfo(directory));
        if (OperatingSystem.IsWindows()) keys.ProtectKeysWithDpapi();
        else File.SetUnixFileMode(directory, OwnerOnly);
    }

    private static bool InsideRepository(string directory)
    {
        for (DirectoryInfo? folder = new(directory); folder is not null; folder = folder.Parent)
        {
            string marker = Path.Combine(folder.FullName, ".git");
            if (Directory.Exists(marker) || File.Exists(marker)) return true;
        }

        return false;
    }

    private static bool UsesSymbolicLink(string directory)
    {
        for (DirectoryInfo? folder = new(directory); folder is not null; folder = folder.Parent)
        {
            // A link whose target is missing does not "exist" but still redirects whatever is written later.
            if (folder.LinkTarget is not null) return true;
        }

        return false;
    }

    private static bool IsInside(string folder, string directory)
    {
        string root = Path.TrimEndingDirectorySeparator(folder) + Path.DirectorySeparatorChar;
        string candidate = Path.TrimEndingDirectorySeparator(directory) + Path.DirectorySeparatorChar;
        return candidate.StartsWith(root, StringComparison.OrdinalIgnoreCase);
    }
}
