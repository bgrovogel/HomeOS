using HomeOS.Core;

namespace HomeOS.Api;

internal sealed class FeedCache
{
    private volatile FeedSnapshot current = new(true, []);
    public FeedSnapshot Current => current;
    public void MarkStale() => current = current with { Stale = true };
    public void Refresh(string text, string owner, DateOnly today, TimeZoneInfo zone)
    {
        try
        {
            current = new(false, CalendarImport.Parse(text, owner, today, zone));
        }
        catch (Exception error) when (error is not OutOfMemoryException)
        {
            MarkStale();
        }
    }
}
