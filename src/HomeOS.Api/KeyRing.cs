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

        directory = Path.GetFullPath(directory);
        if (IsInside(Path.GetFullPath(Path.Combine(database, "..")), directory))
        {
            throw new InvalidOperationException($"{Setting} must be outside the database folder so backups do not carry the keys.");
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

    private static bool IsInside(string folder, string directory)
    {
        string root = Path.TrimEndingDirectorySeparator(folder) + Path.DirectorySeparatorChar;
        string candidate = Path.TrimEndingDirectorySeparator(directory) + Path.DirectorySeparatorChar;
        return candidate.StartsWith(root, StringComparison.OrdinalIgnoreCase);
    }
}
