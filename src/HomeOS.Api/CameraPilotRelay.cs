using HomeOS.Core;
using System.Net.Http.Headers;
using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Relays one operator-selected camera through the paired Local pilot.</summary>
internal sealed partial class CameraPilotRelay(
    IConfiguration configuration,
    HomeAssistantLinkStore store,
    HomeAssistantMonitor monitor,
    HomeAssistantAccount account,
    HomeAssistantCameraStream streams,
    HomeAssistantTransport transport,
    TimeProvider clock, ILogger<CameraPilotRelay> logger) : IDisposable
{
    private const string MediaPath = "/api/v1/camera-pilot/media/";
    private readonly string? entityId = configuration["HomeOS:CameraPilot:AllowedEntity"];
    private readonly HttpClient client = new(transport.Handler, disposeHandler: false)
    {
        Timeout = TimeSpan.FromSeconds(22),
        MaxResponseContentBufferSize = 16 * 1024 * 1024
    };
    private readonly Lock sync = new();
    private readonly Dictionary<string, Uri> resources = [];
    private HomeAssistantLink? activeLink;
    private string? prefix;
    private DateTimeOffset expires;
    private long generation;

    private EntitySummary? Camera => monitor.Current.Entities.FirstOrDefault(item =>
        item.Camera == entityId && item.Camera?.StartsWith("camera.", StringComparison.Ordinal) == true);

    internal IResult Describe() => Camera is { } camera
        ? Results.Ok(new { camera.Name, live = camera.Native })
        : Results.NotFound();

    internal async Task<IResult> OpenAsync(CancellationToken token)
    {
        if (Camera is not { Native: true, Camera: { } entity } || store.Read() is not { } link) return Results.NotFound();
        long operation = Stop();
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(18));
        Uri playlist = await streams.OpenAsync(link, entity, await account.BearerAsync(link, deadline.Token), deadline.Token);
        lock (sync)
        {
            if (generation != operation || token.IsCancellationRequested || store.Read() != link) return Results.StatusCode(409);
            prefix = playlist.AbsolutePath[..(playlist.AbsolutePath.LastIndexOf('/') + 1)];
            if (prefix == "/api/hls/") return Results.StatusCode(502);
            activeLink = link;
            expires = clock.GetUtcNow().AddSeconds(90);
            return Results.Ok(new { playlist = Remember(playlist) });
        }
    }

    internal async Task<IResult> MediaAsync(string id, CancellationToken token)
    {
        HomeAssistantLink? current = store.Read();
        Uri? resource;
        string? streamPrefix;
        long operation;
        lock (sync)
        {
            if (current is null || current != activeLink || clock.GetUtcNow() >= expires ||
                !resources.TryGetValue(id, out resource)) return Results.NotFound();
            streamPrefix = prefix;
            operation = generation;
        }

        using HttpResponseMessage response = await client.GetAsync(resource, token);
        if (!response.IsSuccessStatusCode)
        {
            LogMediaRejected(logger, (int)response.StatusCode);
            return Results.StatusCode(502);
        }
        bool manifest = resource.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase);
        string? text = manifest ? await response.Content.ReadAsStringAsync(token) : null;
        byte[]? bytes = !manifest ? await response.Content.ReadAsByteArrayAsync(token) : null;

        lock (sync)
        {
            if (generation != operation || store.Read() != current) return Results.NotFound();
            expires = clock.GetUtcNow().AddSeconds(90);
            return text is null ? Segment(resource, bytes!) : Manifest(resource, streamPrefix!, text);
        }
    }

    private IResult Manifest(Uri resource, string streamPrefix, string text)
    {
        if (text.Length > 128 * 1024) return Results.StatusCode(502);
        try
        {
            string rewritten = CameraPlaylist.Rewrite(text, resource, streamPrefix, Remember);
            return Results.Text(rewritten, "application/vnd.apple.mpegurl");
        }
        catch (InvalidDataException)
        {
            LogManifestRejected(logger);
            return Results.StatusCode(502);
        }
    }

    private static IResult Segment(Uri resource, byte[] bytes)
    {
        string type = Path.GetExtension(resource.AbsolutePath).ToLowerInvariant() switch
        {
            ".ts" => "video/mp2t",
            ".aac" => "audio/aac",
            _ => "video/mp4"
        };
        return Results.Bytes(bytes, type);
    }

    internal async Task<IResult> SnapshotAsync(CancellationToken token)
    {
        if (Camera is not { Camera: { } entity } || store.Read() is not { } link) return Results.NotFound();
        using var request = new HttpRequestMessage(HttpMethod.Get,
            new Uri(link.Url + "/api/camera_proxy/" + Uri.EscapeDataString(entity)));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await account.BearerAsync(link, token));
        using HttpResponseMessage response = await client.SendAsync(request, token);
        if (!response.IsSuccessStatusCode || response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png"))
            return Results.StatusCode(502);
        byte[] image = await response.Content.ReadAsByteArrayAsync(token);
        if (store.Read() != link) return Results.NotFound();
        return image.Length <= 4 * 1024 * 1024 ? Results.Bytes(image, response.Content.Headers.ContentType.MediaType) : Results.StatusCode(502);
    }

    internal long Stop()
    {
        lock (sync)
        {
            resources.Clear();
            activeLink = null;
            prefix = null;
            return ++generation;
        }
    }

    private string Remember(Uri resource)
    {
        foreach ((string key, Uri value) in resources)
        {
            if (value == resource) return MediaPath + key;
        }
        if (resources.Count >= 256) resources.Remove(resources.Keys.First());
        string id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(18));
        resources.Add(id, resource);
        return MediaPath + id;
    }

    [LoggerMessage(EventId = 3005, Level = LogLevel.Warning, Message = "Home Assistant camera media returned status {StatusCode}.")]
    private static partial void LogMediaRejected(ILogger logger, int statusCode);

    [LoggerMessage(EventId = 3006, Level = LogLevel.Warning, Message = "Home Assistant camera playlist did not match the relay policy.")]
    private static partial void LogManifestRejected(ILogger logger);

    public void Dispose() => client.Dispose();
}
