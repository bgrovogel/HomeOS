namespace HomeOS.Api;

/// <summary>The latest Home Assistant refresh outcome kept by the monitor.</summary>
internal sealed record DeviceSnapshot(string Status, DateTimeOffset? UpdatedAt, IReadOnlyList<HomeOS.Core.EntitySummary> Entities)
{
    internal static readonly DeviceSnapshot Disconnected = new("disconnected", null, []);
}
