namespace HomeOS.Api;

internal sealed class ProviderReader(HttpMessageHandler handler) : IFeedReader, IDisposable
{
    private readonly HttpClient client = new(handler, disposeHandler: false) { MaxResponseContentBufferSize = 2_000_000, Timeout = TimeSpan.FromSeconds(12) };

    /// <inheritdoc />
    public async Task<string> ReadAsync(Uri address, CancellationToken token)
    {
        using HttpResponseMessage result = await client.GetAsync(address, token);
        result.EnsureSuccessStatusCode();
        return await result.Content.ReadAsStringAsync(token);
    }

    public void Dispose() => client.Dispose();
}
