using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Authorizes temporary tabs and approved camera displays for the Local pilot.</summary>
internal sealed class CameraPilotAccess(IConfiguration configuration, TimeProvider clock, TrustedCameraDisplays displays)
{
    private readonly Lock sync = new();
    private readonly DateTimeOffset codeDeadline = clock.GetUtcNow().AddMinutes(5);
    private byte[]? pairingHash = Hash(configuration["HomeOS:CameraPilot:PairingCode"]);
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
            if (trusted)
            {
                displays.Set(TrustedCameraDisplays.Fingerprint(session, origin, proof)!, true);
            }
            pairingHash = null;
            if (trusted) return session;
            sessionHash = Hash(session);
            mediaProofHash = proofHash;
            sessionOrigin = origin;
            sessionDeadline = now.Add(SessionLifetime);
            return session;
        }
    }

    /// <summary>Checks both the browser cookie and the origin-private media proof.</summary>
    internal bool AllowsMedia(string? token, string origin, string? proof)
    {
        lock (sync) return (Current(token, origin) && Matches(mediaProofHash, proof)) || IsApproved(token, origin, proof);
    }

    internal bool Trusted(string? token, string origin, string? proof)
    {
        lock (sync) return IsApproved(token, origin, proof);
    }

    /// <summary>Revokes the current session when the request presents its token.</summary>
    internal bool Revoke(string? token, string origin, string? proof)
    {
        lock (sync)
        {
            if (TrustedCameraDisplays.Fingerprint(token, origin, proof) is { } digest && displays.Contains(digest))
            {
                displays.Set(digest, false);
                return true;
            }
            if (!Current(token, origin) || !Matches(mediaProofHash, proof)) return false;
            sessionHash = null;
            mediaProofHash = null;
            sessionOrigin = null;
            return true;
        }
    }

    private bool IsApproved(string? token, string origin, string? proof) =>
        TrustedCameraDisplays.Fingerprint(token, origin, proof) is { } digest && displays.Contains(digest);

    private bool Current(string? token, string origin) =>
        clock.GetUtcNow() < sessionDeadline && string.Equals(origin, sessionOrigin, StringComparison.OrdinalIgnoreCase)
            && Matches(sessionHash, token);

    private static bool Matches(byte[]? digest, string? code) =>
        digest is not null && Hash(code) is { } presented && CryptographicOperations.FixedTimeEquals(digest, presented);

    private static byte[]? Hash(string? value) =>
        value is { Length: 48 } && value.All(Uri.IsHexDigit) ? SHA256.HashData(Convert.FromHexString(value)) : null;
}
