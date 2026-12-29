namespace HomeOS.Api;

/// <summary>Home Assistant status and entity summaries for the dashboard; never includes the server address or tokens.</summary>
/// <param name="Status">disconnected, connecting, updated or stale.</param>
/// <param name="ConnectionMethod">none, account, or token. This describes the saved link independently of sync status.</param>
/// <param name="UpdatedAt">When states were last read successfully.</param>
/// <param name="AccountLinking">Whether a Home Assistant server is configured for account linking.</param>
/// <param name="ManualToken">Whether this server accepts a pasted long-lived token.</param>
/// <param name="Entities">Summaries from the last successful read; stale keeps them.</param>
internal sealed record DeviceStatus(string Status, string ConnectionMethod, DateTimeOffset? UpdatedAt, bool AccountLinking, bool ManualToken, IReadOnlyList<HomeOS.Core.EntitySummary> Entities);
