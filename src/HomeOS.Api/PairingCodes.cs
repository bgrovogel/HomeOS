using Microsoft.AspNetCore.DataProtection;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>
/// The one-time code that pairs a device. It lives in a file so the command line can issue one for a running hub.
/// </summary>
internal sealed class PairingCodes(HostingProfile profile, IDataProtectionProvider keys, TimeProvider clock)
{
    private const int AllowedFailures = 5;
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    private readonly Lock sync = new();
    private readonly string path = Path.Combine(profile.KeyRingDirectory, $"pairing-{profile.Household:N}.code");
    private readonly IDataProtector protector = keys.CreateProtector("HomeOS.PairingCode.v1", profile.Household.ToString("N"));

    /// <summary>Replaces any outstanding code with a new eight-digit one.</summary>
    internal string Issue()
    {
        string code = RandomNumberGenerator.GetInt32(100_000_000).ToString("D8", CultureInfo.InvariantCulture);
        lock (sync)
        {
            using FileStream held = Hold();
            Save(new PairingCode(Digest(code), clock.GetUtcNow() + Lifetime, clock.GetTimestamp(), 0));
        }
        return code;
    }

    /// <summary>Consumes the code when it matches. Five wrong guesses cancel it.</summary>
    internal bool Redeem(string? code)
    {
        lock (sync)
        {
            using FileStream held = Hold();
            if (Load() is not { } outstanding) return false;
            DateTimeOffset now = clock.GetUtcNow();
            // The system's monotonic counter is shared with the recovery commands and ignores clock changes. The
            // wall clock still covers a restart of the computer and time spent asleep.
            TimeSpan age = clock.GetElapsedTime(outstanding.Issued);
            if (now >= outstanding.Expires || now < outstanding.Expires - Lifetime || age < TimeSpan.Zero || age >= Lifetime)
            {
                File.Delete(path);
                return false;
            }

            if (code is not null && Matches(outstanding.Digest, code))
            {
                File.Delete(path);
                return true;
            }

            if (outstanding.Failures + 1 >= AllowedFailures) File.Delete(path);
            else Save(outstanding with { Failures = outstanding.Failures + 1 });
            return false;
        }
    }

    /// <summary>Discards any outstanding code, which a removed device may have created.</summary>
    internal void Cancel()
    {
        lock (sync)
        {
            using FileStream held = Hold();
            File.Delete(path);
        }
    }

    private static string Digest(string code) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(code)));

    private static bool Matches(string digest, string code) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(digest), Encoding.ASCII.GetBytes(Digest(code)));

    private PairingCode? Load()
    {
        try
        {
            return JsonSerializer.Deserialize<PairingCode>(protector.Unprotect(File.ReadAllBytes(path)));
        }
        catch (Exception error) when (error is FileNotFoundException or DirectoryNotFoundException or CryptographicException or JsonException)
        {
            return null;
        }
    }

    private void Save(PairingCode code) =>
        File.WriteAllBytes(path, protector.Protect(JsonSerializer.SerializeToUtf8Bytes(code)));

    private FileStream Hold() => AccessLock.Take(Path.ChangeExtension(path, ".lock"));
}
