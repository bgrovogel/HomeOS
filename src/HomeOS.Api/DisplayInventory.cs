using System.Security.Cryptography;
using System.Text;

namespace HomeOS.Api;

/// <summary>Defines the host ceiling for camera grants even while the provider is offline.</summary>
internal sealed class DisplayInventory(IConfiguration configuration, HostingProfile profile)
{
    internal readonly string[] Entities = (configuration["HomeOS:CameraPilot:AllowedEntities"]
        ?? configuration["HomeOS:CameraPilot:AllowedEntity"] ?? "")
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Where(id => id.StartsWith("camera.", StringComparison.Ordinal)).Distinct(StringComparer.Ordinal).Take(16).ToArray();

    internal string Key(string entity) => Convert.ToHexStringLower(
        HMACSHA256.HashData(profile.Household.ToByteArray(), Encoding.UTF8.GetBytes("camera-pilot:" + entity)));

    internal string[] Keys => Entities.Select(Key).ToArray();
}
