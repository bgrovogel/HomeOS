namespace HomeOS.Tests;

/// <summary>A clock the test moves by hand.</summary>
internal sealed class SettableClock : TimeProvider
{
    private DateTimeOffset now = new(2028, 2, 29, 12, 0, 0, TimeSpan.Zero);
    private long elapsed = 1;

    /// <summary>The wall clock. Moving it forward also passes time; setting it back does not rewind.</summary>
    public DateTimeOffset Now
    {
        get => now;
        set
        {
            if (value > now) elapsed += (value - now).Ticks;
            now = value;
        }
    }

    public override DateTimeOffset GetUtcNow() => now;

    public override long GetTimestamp() => elapsed;

    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
}
