using HomeOS.Core;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;

namespace HomeOS.Api;

/// <summary>Relays up to two approved cameras through the paired Local pilot.</summary>
internal sealed partial class CameraPilotRelay(
    DisplayInventory inventory,
    HomeAssistantLinkStore store,
    HomeAssistantMonitor monitor,
    HomeAssistantAccount account,
    HomeAssistantCameraStream streams,
    HomeAssistantTransport transport,
    TimeProvider clock, ILogger<CameraPilotRelay> logger) : IDisposable
{
    private const int StreamLimit = 2;
    private readonly string[] approved = inventory.Entities;
    private readonly HttpClient client = new(transport.Handler, disposeHandler: false)
    {
        Timeout = TimeSpan.FromSeconds(22),
        MaxResponseContentBufferSize = 16 * 1024 * 1024
    };
    private readonly Lock sync = new();

    private readonly Dictionary<string, CameraPilotStreamLease> active = new(StringComparer.Ordinal);

    private IEnumerable<EntitySummary> Cameras() => monitor.Current.Entities.Where(item =>
        item.Camera is { } entity && approved.Contains(entity, StringComparer.Ordinal));

    private string Key(string entity) => inventory.Key(entity);

    internal string? Primary => inventory.Keys.FirstOrDefault();

    internal object[] Choices() => approved.Select((entity, index) => new
    {
        key = Key(entity),
        name = Camera(Key(entity))?.Name ?? $"Camera {index + 1} (offline)",
    }).ToArray<object>();

    private EntitySummary? Camera(string? key) => key is null ? Cameras().FirstOrDefault(item => item.Camera == approved.FirstOrDefault()) :
        Cameras().FirstOrDefault(camera => Key(camera.Camera!) == key);

    internal IResult Describe() => Camera(null) is { } camera
        ? Results.Ok(new { camera.Name, live = camera.Native })
        : Results.NotFound();

    internal IResult DescribeAll(CameraDisplay viewer) =>
        Results.Ok(Cameras().Where(camera => viewer.Cameras.Contains(Key(camera.Camera!), StringComparer.Ordinal)).Select(camera => new { key = Key(camera.Camera!), camera.Name, live = camera.Native }));

    internal async Task<IResult> OpenAsync(Guid version, string? key, CancellationToken token)
    {
        if (Camera(key) is not { Native: true, Camera: { } entity } || store.Read() is not { } link) return Results.NotFound();
        string cameraKey = $"{version:N}:{Key(entity)}";
        var session = new CameraPilotStreamLease(link, clock.GetUtcNow().AddSeconds(25));
        if (!Reserve(cameraKey, session)) return Results.Conflict();
        bool completed = false;
        try
        {

            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
            deadline.CancelAfter(TimeSpan.FromSeconds(18));
            Uri playlist = await streams.OpenAsync(link, entity, await account.BearerAsync(link, deadline.Token), deadline.Token);
            string prefix = playlist.AbsolutePath[..(playlist.AbsolutePath.LastIndexOf('/') + 1)];
            if (prefix == "/api/hls/") return Results.StatusCode(502);
            lock (sync)
            {
                if (!IsCurrent(cameraKey, session) || token.IsCancellationRequested || store.Read() != link)
                    return Results.Conflict();
                session.Prefix = prefix;
                session.Expires = clock.GetUtcNow().AddSeconds(90);
                completed = true;
                return Results.Ok(new { playlist = session.Remember(playlist) });
            }
        }
        finally
        {
            if (!completed) Release(cameraKey, session);

        }
    }

    private bool Reserve(string key, CameraPilotStreamLease session)
    {
        lock (sync)
        {
            Prune(session.Link);
            if (active.TryGetValue(key, out CameraPilotStreamLease? existing))
            {
                if (existing.Prefix is null) return false;
            }
            else if (active.Count >= StreamLimit) return false;
            active[key] = session;
            return true;
        }
    }

    private void Prune(HomeAssistantLink? link)
    {
        DateTimeOffset now = clock.GetUtcNow();
        foreach (string key in active.Where(entry => entry.Value.Prefix is not null && (entry.Value.Expires <= now || entry.Value.Link != link)).Select(entry => entry.Key).ToArray())
            active.Remove(key);
    }

    private bool IsCurrent(string key, CameraPilotStreamLease session) => !session.Revoked && active.GetValueOrDefault(key) == session;

    private void Release(string key, CameraPilotStreamLease session)
    {
        lock (sync)
        {
            if (active.GetValueOrDefault(key) == session) active.Remove(key);
            session.ImageClosed?.TrySetResult();
        }
    }

    internal async Task<IResult> MediaAsync(Guid version, string id, IQueryCollection asked, CancellationToken token)
    {
        HomeAssistantLink? current = store.Read();
        Uri resource;
        string key;
        CameraPilotStreamLease session;
        lock (sync)
        {
            Prune(current);
            KeyValuePair<string, CameraPilotStreamLease> found = active.FirstOrDefault(entry =>
                entry.Key.StartsWith($"{version:N}:", StringComparison.Ordinal) && entry.Value.Resources.ContainsKey(id));
            if (found.Value is null) return Results.NotFound();
            (key, session) = found;
            resource = session.Resources[id];
        }

        using HttpResponseMessage response = await client.GetAsync(LowDelayRequest(resource, asked), token);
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
            if (!IsCurrent(key, session) || store.Read() != current) return Results.NotFound();
            session.Expires = clock.GetUtcNow().AddSeconds(90);
            return text is null ? Segment(resource, bytes!) : Manifest(session, resource, text);
        }
    }

    private static readonly string[] LowDelayNames = ["_HLS_msn", "_HLS_part", "_HLS_skip"];

    // A low-delay player asks the playlist to wait for the next part. Only those well formed requests pass on.
    private static Uri LowDelayRequest(Uri resource, IQueryCollection asked)
    {
        if (!resource.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase)) return resource;
        string[] passed = [.. LowDelayNames
            .Select(name => (name, value: asked[name].ToString()))
            .Where(pair => pair.name == "_HLS_skip" ? pair.value is "YES" or "v2" : pair.value.Length is > 0 and < 12 && pair.value.All(char.IsAsciiDigit))
            .Select(pair => $"{pair.name}={pair.value}")];
        if (passed.Length == 0) return resource;
        string query = string.Join('&', new[] { resource.Query.TrimStart('?') }.Concat(passed).Where(part => part.Length > 0));
        return new UriBuilder(resource) { Query = query }.Uri;
    }

    private IResult Manifest(CameraPilotStreamLease session, Uri resource, string text)
    {
        if (text.Length > 128 * 1024) return Results.StatusCode(502);
        try
        {
            string rewritten = CameraPlaylist.Rewrite(text, resource, session.Prefix!, session.Remember);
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

    internal async Task ImagesAsync(Guid version, HttpContext context, string key, Func<bool> authorized)
    {
        if (Camera(key) is not { Native: false, Camera: { } entity } || store.Read() is not { } link)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
        var lease = new CameraPilotStreamLease(link, clock.GetUtcNow(), stop);
        key = $"{version:N}:{key}";
        if (!Reserve(key, lease))
        {
            context.Response.StatusCode = StatusCodes.Status409Conflict;
            return;
        }
        try
        {
            await CopyImageStreamAsync(context.Response, link, entity, authorized, stop);
        }
        catch (Exception error) when (error is HttpRequestException or IOException or InvalidDataException or OperationCanceledException or InvalidOperationException or System.Security.Cryptography.CryptographicException)
        {
            FailImageStream(context, stop);
        }
        finally
        {
            Release(key, lease);
        }
    }

    private async Task CopyImageStreamAsync(HttpResponse output, HomeAssistantLink link, string entity,
        Func<bool> authorized, CancellationTokenSource stop)
    {
        stop.CancelAfter(CameraImageFrames.IdleTimeout);
        using var request = new HttpRequestMessage(HttpMethod.Get,
            new Uri(link.Url + "/api/camera_proxy_stream/" + Uri.EscapeDataString(entity)));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await account.BearerAsync(link, stop.Token));
        using HttpResponseMessage upstream = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, stop.Token);
        if (!upstream.IsSuccessStatusCode) LogMediaRejected(logger, (int)upstream.StatusCode);
        upstream.EnsureSuccessStatusCode();
        await CameraImageFrames.CopyAsync(output, upstream.Content, () => authorized() && store.Read() == link, stop);
        if (!output.HasStarted) output.StatusCode = StatusCodes.Status502BadGateway;
    }

    private void FailImageStream(HttpContext context, CancellationTokenSource stop)
    {
        if (!stop.IsCancellationRequested) LogImageStreamFailed(logger);
        if (!context.Response.HasStarted && !context.RequestAborted.IsCancellationRequested)
            context.Response.StatusCode = StatusCodes.Status502BadGateway;
    }

    [LoggerMessage(EventId = 3009, Level = LogLevel.Warning, Message = "Home Assistant image relay could not continue.")]
    private static partial void LogImageStreamFailed(ILogger logger);

    internal Task<IResult> SnapshotAsync(CancellationToken token) => SnapshotAsync(null, token);

    internal async Task<IResult> SnapshotAsync(string? key, CancellationToken token)
    {
        if (Camera(key) is not { Camera: { } entity } || store.Read() is not { } link) return Results.NotFound();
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

    internal Task StopAsync(Guid version, string? key)
    {
        if (key is null && approved.FirstOrDefault() is { } entity) key = Key(entity);
        if (key is not null)
        {
            lock (sync)
            {
                key = $"{version:N}:{key}";
                Task? closed = active.GetValueOrDefault(key)?.ImageClosed?.Task;
                StopLease(key);
                return closed ?? Task.CompletedTask;
            }
        }
        return Task.CompletedTask;
    }

    internal void StopDisplay(Guid version)
    {
        lock (sync)
        {
            foreach (string key in active.Keys.Where(key => key.StartsWith($"{version:N}:", StringComparison.Ordinal)).ToArray()) StopLease(key);
        }
    }

    private void StopLease(string key)
    {
        if (!active.TryGetValue(key, out CameraPilotStreamLease? session)) return;
        // A closed reservation still occupies its slot until the upstream negotiation exits.
        if (session.Prefix is null)
        {
            session.Revoked = true;
            session.ImageStop?.Cancel();
        }
        else active.Remove(key);
    }

    [LoggerMessage(EventId = 3005, Level = LogLevel.Warning, Message = "Home Assistant camera media returned status {StatusCode}.")]
    private static partial void LogMediaRejected(ILogger logger, int statusCode);

    [LoggerMessage(EventId = 3006, Level = LogLevel.Warning, Message = "Home Assistant camera playlist did not match the relay policy.")]
    private static partial void LogManifestRejected(ILogger logger);

    public void Dispose() => client.Dispose();
}
