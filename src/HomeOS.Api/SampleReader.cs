namespace HomeOS.Api;

internal sealed class SampleReader : IFeedReader
{
    /// <inheritdoc />
    public Task<string> ReadAsync(Uri address, CancellationToken token) =>
        Task.FromResult("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:demo\r\nDTSTART:20280229T120000\r\nSUMMARY:Sample appointment\r\nEND:VEVENT\r\nEND:VCALENDAR");
}
