using HomeOS.Core;
using Microsoft.Data.Sqlite;

namespace HomeOS.Api;

// One offline household feed until account-backed subscriptions are available.
internal sealed class CalendarFeed(HostingProfile profile, TimeProvider clock) : BackgroundService
{
    private const string Owner = "Family";
    private const string Sample = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:holiday\r\nDTSTART;VALUE=DATE:20280229\r\nSUMMARY:Holiday\r\nEND:VEVENT\r\nEND:VCALENDAR";
    private readonly FeedCache cache = new();
    private volatile bool configured;
    private readonly TaskCompletionSource ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public IReadOnlyList<ImportedEvent> Events => cache.Current.Events;
    public FeedHealth[] Status => configured ? [new(Owner, cache.Current.Stale)] : [];

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        await RefreshAsync(cancellationToken);
        await base.StartAsync(cancellationToken);
        await ready.Task.WaitAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10), clock);
        ready.TrySetResult();
        while (await timer.WaitForNextTickAsync(stoppingToken))
            await RefreshAsync(stoppingToken);
    }

    internal async Task RefreshAsync(CancellationToken token)
    {
        if (profile.Samples)
        {
            cache.Refresh(Sample, Owner, new DateOnly(2028, 2, 29), TimeZoneInfo.Utc);
            configured = true;
            return;
        }

        string database = new SqliteConnectionStringBuilder(profile.Connection).DataSource;
        string path = Path.Combine(database + ".feeds", profile.Household.ToString("N"), "Family.ics");
        if (!configured && !File.Exists(path)) return;
        configured = true;
        try
        {
            await using FileStream file = File.OpenRead(path);
            if (file.Length > 2_000_000) throw new InvalidDataException("Oversized calendar.");
            using var reader = new StreamReader(file);
            string text = await reader.ReadToEndAsync(token);
            cache.Refresh(text, Owner, DateOnly.FromDateTime(clock.GetLocalNow().DateTime), clock.LocalTimeZone);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            cache.MarkStale();
        }
    }
}

internal sealed record FeedHealth(string Owner, bool Stale);
