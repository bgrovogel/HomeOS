using System.Text.Json.Serialization;

namespace HomeOS.Api;

/// <summary>The Home Assistant /auth/token response fields HomeOS reads.</summary>
internal sealed record TokenGrant(
    [property: JsonPropertyName("access_token")] string? AccessToken,
    [property: JsonPropertyName("expires_in")] double ExpiresIn,
    [property: JsonPropertyName("refresh_token")] string? RefreshToken);
