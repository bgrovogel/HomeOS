using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Manages one short-lived camera viewer session for the Local pilot.</summary>
internal sealed class CameraPilotAccess(IConfiguration configuration, TimeProvider clock)
{
    private readonly Lock sync = new();
    private readonly DateTimeOffset codeDeadline = clock.GetUtcNow().AddMinutes(5);
    private byte[]? pairingHash = Hash(configuration["HomeOS:CameraPilot:PairingCode"]);
    private byte[]? sessionHash;
    private byte[]? mediaProofHash;
    private string? sessionOrigin;
    private DateTimeOffset sessionDeadline;

    internal static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(1);

    /// <summary>Reports whether the operator supplied a well-formed startup code.</summary>
    internal bool Enabled => pairingHash is not null;

    /// <summary>Consumes the startup code and returns a new browser token when valid.</summary>
    internal string? Pair(string? code, string origin, string? proof)
    {
        lock (sync)
        {
            DateTimeOffset now = clock.GetUtcNow();
            byte[]? proofHash = Hash(proof);
            if (proofHash is null || now >= codeDeadline || !Matches(pairingHash, code)) return null;
            pairingHash = null;
            string session = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(24));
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
        lock (sync) return Current(token, origin) && Matches(mediaProofHash, proof);
    }

    /// <summary>Revokes the current session when the request presents its token.</summary>
    internal bool Revoke(string? token, string origin)
    {
        lock (sync)
        {
            if (!Current(token, origin)) return false;
            sessionHash = null;
            mediaProofHash = null;
            sessionOrigin = null;
            return true;
        }
    }

    private bool Current(string? token, string origin) =>
        clock.GetUtcNow() < sessionDeadline && string.Equals(origin, sessionOrigin, StringComparison.OrdinalIgnoreCase)
            && Matches(sessionHash, token);

    private static bool Matches(byte[]? digest, string? code) =>
        digest is not null && Hash(code) is { } presented && CryptographicOperations.FixedTimeEquals(digest, presented);

    private static byte[]? Hash(string? value) =>
        value is { Length: 48 } && value.All(Uri.IsHexDigit) ? SHA256.HashData(Convert.FromHexString(value)) : null;
}
