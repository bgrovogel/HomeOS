namespace HomeOS.Api;

internal interface IFeedReader
{
    /// <summary>Returns the calendar subscription document as text.</summary>
    /// <param name="address">The validated subscription URI.</param>
    /// <param name="token">Cancellation for the read.</param>
    Task<string> ReadAsync(Uri address, CancellationToken token);
}
