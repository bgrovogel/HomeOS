using HomeOS.Core;
using System.Security.Cryptography;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Reads Home Assistant states every 30 seconds and keeps the latest summaries in memory.</summary>
internal sealed partial class HomeAssistantMonitor(HomeAssistantLinkStore store, HomeAssistantAccount account,
    HomeAssistantTransport transport, TimeProvider clock, HostingProfile profile, ILogger<HomeAssistantMonitor> logger) : BackgroundService
{
    internal static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);
    private readonly HttpClient client = new(transport.Handler, disposeHandler: false) { Timeout = TimeSpan.FromSeconds(12) };
    private readonly SemaphoreSlim gate = new(1, 1);
    private volatile DeviceSnapshot current = DeviceSnapshot.Disconnected;

    internal DeviceSnapshot Current => current;

    internal async Task<DeviceSnapshot> LinkAsync(HomeAssistantLink link, CancellationToken token)
    {
        await gate.WaitAsync(token);
        try { return await SaveLinkAsync(link, token); }
        finally { gate.Release(); }
    }

    internal async Task<bool> CompleteSignInAsync(HomeAssistantLink link, long generation, CancellationToken token)
    {
        await gate.WaitAsync(token);
        try
        {
            if (!account.IsCurrent(generation)) return false;
            await SaveLinkAsync(link, token);
            return true;
        }
        finally { gate.Release(); }
    }

    private async Task<DeviceSnapshot> SaveLinkAsync(HomeAssistantLink link, CancellationToken token)
    {
        store.Save(link);
        current = new DeviceSnapshot("connecting", ConnectionMethod(link), null, []);
        await RefreshCoreAsync(token);
        return current;
    }

    internal async Task<DeviceSnapshot> UnlinkAsync(CancellationToken token)
    {
        await gate.WaitAsync(token);
        try
        {
            HomeAssistantLink? link = store.Read();
            store.Save(null);
            current = DeviceSnapshot.Disconnected;
            account.Forget();
            if (link is not null) await account.RevokeAsync(link, token);
            return current;
        }
        finally { gate.Release(); }
    }

    public override void Dispose()
    {
        client.Dispose();
        gate.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            await gate.WaitAsync(stoppingToken);
            try { await RefreshCoreAsync(stoppingToken); }
            finally { gate.Release(); }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    [LoggerMessage(EventId = 3001, Level = LogLevel.Debug, Message = "Home Assistant refresh read {Count} entities in {DurationMs} ms")]
    private static partial void LogRefreshed(ILogger logger, int count, long durationMs);

    [LoggerMessage(EventId = 3002, Level = LogLevel.Warning,
        Message = "Home Assistant refresh failed during {Operation} with status {StatusCode} after {DurationMs} ms; keeping the last states.")]
    private static partial void LogRefreshFailed(ILogger logger, string operation, int statusCode, long durationMs);

    [LoggerMessage(EventId = 3003, Level = LogLevel.Warning,
        Message = "A saved Home Assistant credential could not be decrypted during {Operation} for household {HouseholdId}; link Home Assistant again.")]
    private static partial void LogUndecryptable(ILogger logger, string operation, Guid householdId);

    private async Task RefreshCoreAsync(CancellationToken token)
    {
        HomeAssistantLink? link = store.Read();
        if (link is null)
        {
            current = DeviceSnapshot.Disconnected;
            return;
        }
        string method = ConnectionMethod(link);
        if (current.Status == "disconnected") current = new DeviceSnapshot("connecting", method, null, []);
        long started = clock.GetTimestamp();
        try
        {
            IReadOnlyList<EntitySummary> entities = await ReadAsync(link, token);
            current = new DeviceSnapshot("updated", method, clock.GetUtcNow(), entities);
            long duration = Elapsed(started);
            LogRefreshed(logger, entities.Count, duration);
        }
        catch (Exception error) when (!token.IsCancellationRequested && error is HttpRequestException or TaskCanceledException
            or JsonException or InvalidDataException or InvalidOperationException or CryptographicException)
        {
            ReportFailure(error, method, started);
        }
    }

    private void ReportFailure(Exception error, string method, long started)
    {
        // Retrying cannot bring back a lost key, so say what will fix it. A key file that is only busy clears by itself.
        bool lost = error is CryptographicException { InnerException: not (IOException or UnauthorizedAccessException) };
        current = current with { Status = lost ? "relink" : "stale", ConnectionMethod = method };
        if (error is CryptographicException)
        {
            LogUndecryptable(logger, "refresh", profile.Household);
            return;
        }
        int status = error is HttpRequestException { StatusCode: { } code } ? (int)code : 0;
        long duration = Elapsed(started);
        LogRefreshFailed(logger, "refresh", status, duration);
    }

    private async Task<IReadOnlyList<EntitySummary>> ReadAsync(HomeAssistantLink link, CancellationToken token)
    {
        string bearer = await account.BearerAsync(link, token);
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(link.Url + "/api/states"));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", bearer);
        using HttpResponseMessage response = await client.SendAsync(request, token);
        response.EnsureSuccessStatusCode();
        await using Stream body = await response.Content.ReadAsStreamAsync(token);
        return EntitySummaries.Summarize(await HomeAssistantStates.ParseAsync(body, token));
    }

    private static string ConnectionMethod(HomeAssistantLink link) => link.ClientId is null ? "token" : "account";

    private long Elapsed(long started) => (long)clock.GetElapsedTime(started).TotalMilliseconds;
}
