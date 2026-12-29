using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Stores only household-bound camera credential digests outside database backups.</summary>
internal sealed class TrustedCameraDisplays(HostingProfile profile, IDataProtectionProvider keys)
{
    private readonly string path = Path.Combine(profile.KeyRingDirectory, $"camera-displays-{profile.Household:N}.bin");
    private readonly IDataProtector protector = keys.CreateProtector("HomeOS.CameraDisplays.v1", profile.Household.ToString("N"));

    // CameraPilotAccess serializes all reads and writes, including checks between frames.
    private HashSet<string>? approved;

    internal bool Contains(string digest) => Displays().Contains(digest);

    internal void Set(string digest, bool trusted)
    {
        var updated = new HashSet<string>(Displays(), StringComparer.Ordinal);
        if (trusted) updated.Add(digest);
        else updated.Remove(digest);
        byte[] encrypted = protector.Protect(JsonSerializer.SerializeToUtf8Bytes(updated));
        string staging = path + ".pending";
        using (var file = new FileStream(staging, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            file.Write(encrypted);
            file.Flush(flushToDisk: true);
        }
        File.Move(staging, path, overwrite: true);
        approved = updated;
    }

    private HashSet<string> Displays()
    {
        if (approved is not null) return approved;
        try
        {
            byte[] data = protector.Unprotect(File.ReadAllBytes(path));
            approved = JsonSerializer.Deserialize<HashSet<string>>(data) ?? throw new InvalidDataException();
        }
        catch (FileNotFoundException)
        {
            approved = [];
        }
        return approved;
    }

    internal static string? Fingerprint(string? token, string origin, string? proof)
    {
        if (token is not { Length: 48 } || proof is not { Length: 48 }) return null;
        byte[] input = Encoding.UTF8.GetBytes($"{origin}\n{token}\n{proof}");
        return Convert.ToHexStringLower(SHA256.HashData(input));
    }
}
