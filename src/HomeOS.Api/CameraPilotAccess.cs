using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Authorizes temporary tabs and approved camera displays for the Local pilot.</summary>
internal sealed class CameraPilotAccess(IConfiguration configuration, TimeProvider clock, TrustedCameraDisplays displays, DisplayInventory inventory)
{
    private readonly Lock sync = new();
    private readonly DateTimeOffset codeDeadline = clock.GetUtcNow().AddMinutes(5);
    private readonly byte[]? manager = Hash(configuration["HomeOS:CameraPilot:ManagerCode"]);
    private CameraDisplay? temporary;
    private byte[]? pairingHash = EnrollmentHash(configuration);
    private byte[]? sessionHash;
    private byte[]? mediaProofHash;
    private string? sessionOrigin;
    private DateTimeOffset sessionDeadline;

    internal static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(1);

    /// <summary>Allows an operator to resume a trusted wall without generating a new code.</summary>
    internal bool Enabled { get; } = configuration.GetValue<bool?>("HomeOS:CameraPilot:Enabled")
        ?? Hash(configuration["HomeOS:CameraPilot:PairingCode"]) is not null;

    // Browser persistence is renewed when the display loads. Server approval has no time limit.
    internal static readonly TimeSpan DisplayCookieLifetime = TimeSpan.FromDays(365);

    /// <summary>Consumes the startup code and returns a new browser token when valid.</summary>
    internal string? Pair(string? code, string origin, string? proof, bool trusted)
    {
        lock (sync)
        {
            DateTimeOffset now = clock.GetUtcNow();
            byte[]? proofHash = Hash(proof);
            if (proofHash is null || now >= codeDeadline || !Matches(pairingHash, code)) return null;
            string session = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(24));
            CameraDisplay display = CameraDisplay.Create(manager is null ? inventory.Keys : [], trusted);
            if (trusted)
            {
                displays.Add(TrustedCameraDisplays.Fingerprint(session, origin, proof)!, display);
            }
            pairingHash = null;
            if (trusted) return session;
            temporary = display;
            sessionHash = Hash(session);
            mediaProofHash = proofHash;
            sessionOrigin = origin;
            sessionDeadline = now.Add(SessionLifetime);
            return session;
        }
    }

    internal bool Manages(string? code) => Matches(manager, code);

    internal CameraDisplay? Viewer(string? token, string origin, string? proof)
    {
        lock (sync)
        {
            if (Current(token, origin) && Matches(mediaProofHash, proof)) return temporary;
            return TrustedCameraDisplays.Fingerprint(token, origin, proof) is { } digest ? displays.Find(digest) : null;
        }
    }

    internal CameraDisplay[] List()
    {
        lock (sync)
        {
            if (clock.GetUtcNow() < sessionDeadline && temporary is not null) return [.. displays.All, temporary];
            return displays.All.ToArray();
        }
    }

    // Compare and replace inside the same lock that guards authorization between frames.
    internal bool Change(Guid id, Guid version, CameraDisplay? replacement)
    {
        lock (sync)
        {
            if (temporary?.Id == id)
            {
                if (temporary.Version != version || clock.GetUtcNow() >= sessionDeadline) return false;
                temporary = replacement;
                return true;
            }
            if (!displays.All.Any(item => item.Id == id && item.Version == version)) return false;
            displays.Replace(id, replacement);
            return true;
        }
    }

    private bool Current(string? token, string origin) =>
        clock.GetUtcNow() < sessionDeadline && string.Equals(origin, sessionOrigin, StringComparison.OrdinalIgnoreCase)
            && Matches(sessionHash, token);

    private static byte[]? EnrollmentHash(IConfiguration settings)
    {
        string? pairing = settings["HomeOS:CameraPilot:PairingCode"];
        string? configured = settings["HomeOS:CameraPilot:ManagerCode"];
        if (configured is null) return Hash(pairing);

        // A malformed or shared operator code must never fall back to broad legacy enrollment.
        byte[]? operatorHash = Hash(configured);
        return operatorHash is null || Matches(operatorHash, pairing) ? null : Hash(pairing);
    }

    private static bool Matches(byte[]? digest, string? code) =>
        digest is not null && Hash(code) is { } presented && CryptographicOperations.FixedTimeEquals(digest, presented);

    private static byte[]? Hash(string? value) =>
        value is { Length: 48 } && value.All(Uri.IsHexDigit) ? SHA256.HashData(Convert.FromHexString(value)) : null;
}
