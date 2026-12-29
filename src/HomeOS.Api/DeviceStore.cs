using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>
/// The household's paired devices, encrypted beside the key ring and outside database backups. The file is read
/// for every question, so the command line can change it while the hub runs.
/// </summary>
internal sealed class DeviceStore(HostingProfile profile, IDataProtectionProvider keys, TimeProvider clock)
{
    private static readonly TimeSpan Lapse = TimeSpan.FromDays(90);
    private static readonly TimeSpan TouchInterval = TimeSpan.FromHours(1);

    private readonly Lock sync = new();
    private readonly string path = FileFor(profile);
    private readonly IDataProtector protector = keys.CreateProtector("HomeOS.Devices.v1", profile.Household.ToString("N"));

    internal static string FileFor(HostingProfile profile) =>
        Path.Combine(profile.KeyRingDirectory, $"devices-{profile.Household:N}.bin");

    /// <summary>Creates an empty list when the household has none.</summary>
    internal void Prepare()
    {
        lock (sync)
        {
            using FileStream held = Hold();
            if (!File.Exists(path)) Save([]);
        }
    }

    /// <summary>Pairs a device and returns the secret its browser must present.</summary>
    internal string Add(string name) => Pair(name, static () => true)!;

    /// <summary>
    /// Adds a device when its code redeems, holding the list throughout so a removal cannot fall between the two.
    /// </summary>
    internal string? Pair(string name, Func<bool> redeem)
    {
        string secret = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(24));
        DateTimeOffset now = clock.GetUtcNow();
        lock (sync)
        {
            using FileStream held = Hold();
            if (!redeem()) return null;
            Save([.. Load(), new PairedDevice(Guid.NewGuid(), name, Digest(secret), now, now)]);
        }
        return secret;
    }

    /// <summary>Returns the device holding this secret, or nothing when it is unknown or has lapsed.</summary>
    internal PairedDevice? Accept(string? secret)
    {
        if (secret is not { Length: 48 }) return null;
        string digest = Digest(secret);
        DateTimeOffset now = clock.GetUtcNow();
        lock (sync)
        {
            using FileStream held = Hold();
            List<PairedDevice> devices = Load();
            int index = devices.FindIndex(device => device.Digest == digest);
            if (index < 0 || now - devices[index].LastSeen >= Lapse) return null;
            if (now - devices[index].LastSeen >= TouchInterval)
            {
                devices[index] = devices[index] with { LastSeen = now };
                Save(devices);
            }

            return devices[index];
        }
    }

    internal IReadOnlyList<PairedDevice> All()
    {
        lock (sync)
        {
            using FileStream held = Hold();
            return Load();
        }
    }

    internal bool Holds(Guid id) => All().Any(device => device.Id == id);

    /// <summary>Runs <paramref name="issue"/> only while the device is still paired and cannot be removed.</summary>
    internal string? IfHolds(Guid id, Func<string> issue)
    {
        lock (sync)
        {
            using FileStream held = Hold();
            return Load().Any(device => device.Id == id) ? issue() : null;
        }
    }

    /// <summary>Removes one device, first running <paramref name="whileHeld"/> so no pairing can intervene.</summary>
    internal bool Remove(Guid id, Action? whileHeld = null)
    {
        lock (sync)
        {
            using FileStream held = Hold();
            List<PairedDevice> devices = Load();
            if (devices.RemoveAll(device => device.Id == id) == 0) return false;
            whileHeld?.Invoke();
            Save(devices);
            return true;
        }
    }

    internal void RemoveAll() => RemoveAll(static () => { });

    internal void RemoveAll(Action whileHeld)
    {
        lock (sync)
        {
            using FileStream held = Hold();
            whileHeld();
            Save([]);
        }
    }

    private FileStream Hold() => AccessLock.Take(Path.ChangeExtension(path, ".lock"));

    private static string Digest(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    // A list that cannot be decrypted or parsed admits nobody; pairing again replaces it.
    private List<PairedDevice> Load()
    {
        try
        {
            return JsonSerializer.Deserialize<List<PairedDevice>>(protector.Unprotect(File.ReadAllBytes(path))) ?? [];
        }
        catch (Exception error) when (error is FileNotFoundException or DirectoryNotFoundException or CryptographicException or JsonException)
        {
            return [];
        }
    }

    private void Save(List<PairedDevice> devices)
    {
        string staging = path + ".pending";
        using (var file = new FileStream(staging, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            file.Write(protector.Protect(JsonSerializer.SerializeToUtf8Bytes(devices)));
            file.Flush(flushToDisk: true);
        }

        File.Move(staging, path, overwrite: true);
    }
}
