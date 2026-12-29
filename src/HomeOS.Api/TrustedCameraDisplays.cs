using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Stores protected grants indexed by household-bound credential digests outside database backups.</summary>
internal sealed class TrustedCameraDisplays(HostingProfile profile, IDataProtectionProvider keys, DisplayInventory inventory)
{
    private readonly string path = Path.Combine(profile.KeyRingDirectory, $"camera-displays-{profile.Household:N}.bin");
    private readonly IDataProtector protector = keys.CreateProtector("HomeOS.CameraDisplays.v1", profile.Household.ToString("N"));

    // CameraPilotAccess serializes all reads and writes, including checks between frames.
    private Dictionary<string, CameraDisplay>? approved;

    internal CameraDisplay? Find(string digest) => Displays().GetValueOrDefault(digest);

    internal IEnumerable<CameraDisplay> All => Displays().Values;

    internal void Add(string digest, CameraDisplay display)
    {
        var updated = new Dictionary<string, CameraDisplay>(Displays(), StringComparer.Ordinal) { [digest] = display };
        Save(updated);
    }

    internal void Replace(Guid id, CameraDisplay? display)
    {
        string digest = Displays().Single(pair => pair.Value.Id == id).Key;
        if (display is not null) Add(digest, display);
        else
        {
            var updated = new Dictionary<string, CameraDisplay>(Displays(), StringComparer.Ordinal);
            updated.Remove(digest);
            Save(updated);
        }
    }

    private void Save(Dictionary<string, CameraDisplay> updated)
    {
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

    private Dictionary<string, CameraDisplay> Displays()
    {
        if (approved is not null) return approved;
        try
        {
            byte[] data = protector.Unprotect(File.ReadAllBytes(path));
            // OPS-03 used a protected array of fingerprints. Freeze its current allowlist on upgrade.
            using JsonDocument document = JsonDocument.Parse(data);
            if (document.RootElement.ValueKind == JsonValueKind.Array)
            {
                string[] legacy = JsonSerializer.Deserialize<string[]>(data) ?? throw new InvalidDataException();
                Save(legacy.ToDictionary(value => value, _ => CameraDisplay.Create(inventory.Keys, true), StringComparer.Ordinal));
            }
            else approved = JsonSerializer.Deserialize<Dictionary<string, CameraDisplay>>(data) ?? throw new InvalidDataException();
        }
        catch (FileNotFoundException)
        {
            approved = [];
        }
        return approved ?? throw new InvalidDataException();
    }

    internal static string? Fingerprint(string? token, string origin, string? proof)
    {
        if (token is not { Length: 48 } || proof is not { Length: 48 }) return null;
        byte[] input = Encoding.UTF8.GetBytes($"{origin}\n{token}\n{proof}");
        return Convert.ToHexStringLower(SHA256.HashData(input));
    }
}
