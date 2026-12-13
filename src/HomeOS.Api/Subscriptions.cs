using HomeOS.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace HomeOS.Api;

internal sealed record LinkRequest(string Provider, string Owner, string Url)
{
    public Uri? Address()
    {
        if (string.IsNullOrWhiteSpace(Url) || Url.Length > 4096 || string.IsNullOrWhiteSpace(Owner)
            || Owner.Length > 80 || Owner.Trim() != Owner || Owner == "Everyone" || Owner.Any(char.IsControl)) return null;
        var value = Url.Trim();
        if (Provider == "Apple" && value.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase))
            value = "https://" + value[9..];
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != "https"
            || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || uri.AbsolutePath == "/") return null;
        var host = uri.IdnHost;
        var allowed = Provider switch
        {
            "Google" => host == "calendar.google.com" && uri.AbsolutePath.StartsWith("/calendar/ical/", StringComparison.Ordinal),
            "Apple" => host == "icloud.com" || host.EndsWith(".icloud.com", StringComparison.Ordinal),
            "Outlook" => host is "outlook.office365.com" or "outlook.office.com" or "outlook.live.com",
            _ => false
        };
        return allowed ? uri : null;
    }
}

internal interface IFeedReader
{
    Task<string> ReadAsync(Uri address, CancellationToken token);
}

internal sealed class SampleReader : IFeedReader
{
    public Task<string> ReadAsync(Uri address, CancellationToken token) =>
        Task.FromResult("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:demo\r\nDTSTART:20280229T120000\r\nSUMMARY:Sample appointment\r\nEND:VEVENT\r\nEND:VCALENDAR");
}

internal sealed class ProviderReader(HttpMessageHandler handler) : IFeedReader, IDisposable
{
    private readonly HttpClient client = new(handler, disposeHandler: false) { MaxResponseContentBufferSize = 2_000_000, Timeout = TimeSpan.FromSeconds(12) };

    public async Task<string> ReadAsync(Uri address, CancellationToken token)
    {
        using var result = await client.GetAsync(address, token);
        result.EnsureSuccessStatusCode();
        return await result.Content.ReadAsStringAsync(token);
    }

    public void Dispose() => client.Dispose();
}

internal sealed record SubscriptionInfo(Guid Id, string Provider, string Owner, bool Stale);

internal sealed class Subscriptions(HostingProfile profile, TimeProvider clock, IFeedReader reader,
    IDataProtectionProvider protection, IServiceScopeFactory scopes) : BackgroundService
{
    private sealed record Link(Guid Id, string Provider, string Owner, string ProtectedUrl, FeedCache Cache);
    private readonly IDataProtector protector = protection.CreateProtector("HomeOS.ICS.v1", profile.Household.ToString("N"));
    private readonly SemaphoreSlim changes = new(1, 1);
    private volatile Link[] links = [];

    public IEnumerable<ImportedEvent> Events => links.SelectMany(link => link.Cache.Current.Events
        .Select(item => item with { Id = $"{link.Id:N}-{item.Id}" }));

    public IEnumerable<SubscriptionInfo> Status => links.Select(Describe);

    private static SubscriptionInfo Describe(Link link) =>
        new(link.Id, link.Provider, link.Owner, link.Cache.Current.Stale);

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CalendarDatabase>();
        await db.Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS FeedLinks (
                Household TEXT NOT NULL, Id TEXT NOT NULL, Provider TEXT NOT NULL,
                Owner TEXT NOT NULL, ProtectedUrl TEXT NOT NULL, PRIMARY KEY (Household,Id)
            )
            """, cancellationToken);
        var rows = await db.FeedLinks.AsNoTracking().ToListAsync(cancellationToken);
        links = rows.Select(r => new Link(r.Id, r.Provider, r.Owner, r.ProtectedUrl, new FeedCache())).ToArray();
        await base.StartAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10), clock);
        do
        {
            foreach (var link in links) await RefreshAsync(link, stoppingToken);
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RefreshAsync(Link link, CancellationToken token)
    {
        try
        {
            var uri = new LinkRequest(link.Provider, link.Owner, protector.Unprotect(link.ProtectedUrl)).Address();
            if (uri is null) { link.Cache.MarkStale(); return; }
            var content = await reader.ReadAsync(uri, token);
            var today = profile.Samples ? new DateOnly(2028, 2, 29) : DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
            link.Cache.Refresh(content, link.Owner, today, clock.LocalTimeZone);
        }
        catch (Exception error) when (!token.IsCancellationRequested && error is HttpRequestException
            or TaskCanceledException or System.Security.Cryptography.CryptographicException)
        {
            link.Cache.MarkStale();
        }
    }

    private bool Matches(Link link, Uri address)
    {
        try { return protector.Unprotect(link.ProtectedUrl) == address.AbsoluteUri; }
        catch (System.Security.Cryptography.CryptographicException) { return false; }
    }

    public async Task<IResult> AddAsync(LinkRequest body, CalendarDatabase db, CancellationToken token)
    {
        var address = body.Address();
        if (address is null) return Results.BadRequest();
        await changes.WaitAsync(token);
        try
        {
            if (links.Length >= 24 || links.Any(link => Matches(link, address))) return Results.Conflict();
            var link = new Link(Guid.NewGuid(), body.Provider, body.Owner, protector.Protect(address.AbsoluteUri), new FeedCache());
            await RefreshAsync(link, token);
            if (link.Cache.Current.Stale) return Results.Problem(statusCode: 502, title: "Unable to read the calendar.");
            db.FeedLinks.Add(new FeedLink(profile.Household, link.Id, link.Provider, link.Owner, link.ProtectedUrl));
            await db.SaveChangesAsync(token);
            links = [.. links, link];
            return Results.Created($"/api/v1/calendar/feeds/{link.Id}", Describe(link));
        }
        finally { changes.Release(); }
    }

    public async Task<IResult> RemoveAsync(Guid id, CalendarDatabase db, CancellationToken token)
    {
        await changes.WaitAsync(token);
        try
        {
            var removed = await db.FeedLinks.Where(link => link.Id == id).ExecuteDeleteAsync(token);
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
