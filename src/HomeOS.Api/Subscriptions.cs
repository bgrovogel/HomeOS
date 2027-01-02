using HomeOS.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace HomeOS.Api;

internal sealed partial class Subscriptions(HostingProfile profile, TimeProvider clock, IFeedReader reader,
    IDataProtectionProvider protection, IServiceScopeFactory scopes, ILogger<Subscriptions> logger) : BackgroundService
{
    private readonly IDataProtector protector = protection.CreateProtector("HomeOS.ICS.v1", profile.Household.ToString("N"));
    private readonly SemaphoreSlim changes = new(1, 1);
    private volatile SubscriptionLink[] links = [];

    public IEnumerable<ImportedEvent> Events(CalendarDatabase store) =>
        CurrentLinks(store).SelectMany(link => link.Cache.Current.Events.Select(item => item with
        {
            Id = $"{link.Id:N}-{item.Id}",
            Person = link.Owner,
            CalendarId = link.Id,
        }));

    public IEnumerable<SubscriptionInfo> Status(CalendarDatabase store) => CurrentLinks(store).Select(Describe);

    private SubscriptionLink[] CurrentLinks(CalendarDatabase store)
    {
        SubscriptionLink[] snapshot = links;
        if (snapshot.Length == 0) return [];
        Dictionary<Guid, string> owners = store.FeedLinks.AsNoTracking().ToDictionary(row => row.Id, row => row.Owner);
        return snapshot.Where(link => owners.ContainsKey(link.Id)).Select(link => link with { Owner = owners[link.Id] }).ToArray();
    }

    private static SubscriptionInfo Describe(SubscriptionLink link) =>
        new(link.Id, link.Provider, link.Owner, link.Cache.Current.Stale);

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        using IServiceScope scope = scopes.CreateScope();
        CalendarDatabase store = scope.ServiceProvider.GetRequiredService<CalendarDatabase>();
        List<FeedLink> rows = await store.FeedLinks.AsNoTracking().ToListAsync(cancellationToken);
        links = rows.Select(row => new SubscriptionLink(row.Id, row.Provider, row.Owner, row.ProtectedUrl, new FeedCache())).ToArray();
        await base.StartAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10), clock);
        do
        {
            foreach (SubscriptionLink link in links) await RefreshAsync(link, stoppingToken);
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RefreshAsync(SubscriptionLink link, CancellationToken token)
    {
        try
        {
            string? url = Reveal(link);
            Uri? uri = url is null ? null : new LinkRequest(link.Provider, link.Owner, url).Address();
            if (uri is null) { link.Cache.MarkStale(); return; }
            string content = await reader.ReadAsync(uri, token);
            DateOnly today = profile.Samples ? new DateOnly(2028, 2, 29) : DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
            link.Cache.Refresh(content, link.Owner, today, clock.LocalTimeZone);
        }
        catch (Exception error) when (!token.IsCancellationRequested && error is HttpRequestException
            or TaskCanceledException or System.Security.Cryptography.CryptographicException)
        {
            link.Cache.MarkStale();
        }
    }

    private string? Reveal(SubscriptionLink link)
    {
        try { return protector.Unprotect(link.ProtectedUrl); }
        catch (System.Security.Cryptography.CryptographicException)
        {
            // The keys that sealed this link are gone; report only that, never the URL, payload or exception text.
            LogUndecryptable(logger, "refresh", profile.Household);
            return null;
        }
    }

    [LoggerMessage(EventId = 2001, Level = LogLevel.Warning,
        Message = "A saved calendar link could not be decrypted during {Operation} for household {HouseholdId}; remove it and link the calendar again.")]
    private static partial void LogUndecryptable(ILogger logger, string operation, Guid householdId);

    private bool Matches(SubscriptionLink link, Uri address)
    {
        try { return protector.Unprotect(link.ProtectedUrl) == address.AbsoluteUri; }
        catch (System.Security.Cryptography.CryptographicException) { return false; }
    }

    public async Task<IResult> AddAsync(LinkRequest body, CalendarDatabase store, CancellationToken token)
    {
        Uri? address = body.Address();
        if (address is null) return Results.BadRequest();
        await changes.WaitAsync(token);
        try
        {
            if (links.Length >= 24 || links.Any(link => Matches(link, address))) return Results.Conflict();
            var link = new SubscriptionLink(Guid.NewGuid(), body.Provider, body.Owner, protector.Protect(address.AbsoluteUri), new FeedCache());
            await RefreshAsync(link, token);
            if (link.Cache.Current.Stale) return Results.Problem(statusCode: 502, title: "Unable to read the calendar.");
            store.FeedLinks.Add(new FeedLink(profile.Household, link.Id, link.Provider, link.Owner, link.ProtectedUrl));
            await store.SaveChangesAsync(token);
            links = [.. links, link];
            return Results.Created($"/api/v1/calendar/feeds/{link.Id}", Describe(link));
        }
        finally { changes.Release(); }
    }

    public async Task<IResult> RemoveAsync(Guid id, CalendarDatabase store, CancellationToken token)
    {
        await changes.WaitAsync(token);
        try
        {
            int removed = await store.FeedLinks.Where(link => link.Id == id).ExecuteDeleteAsync(token);
            links = links.Where(link => link.Id != id).ToArray();
            return removed == 0 ? Results.NotFound() : Results.NoContent();
        }
        finally { changes.Release(); }
    }

    public override void Dispose()
    {
        changes.Dispose();
        base.Dispose();
    }
}
