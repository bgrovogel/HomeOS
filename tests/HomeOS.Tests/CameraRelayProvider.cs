using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using System.Net.WebSockets;
using System.Text.Json;

namespace HomeOS.Tests;

// A synthetic provider on a dynamic loopback port, with a real WebSocket and deterministic HLS bodies.
internal sealed class CameraRelayProvider(string scenario) : IAsyncDisposable
{
    private WebApplication? server;
    internal Func<CancellationToken, Task>? PauseStreamRequests { get; set; }
    /// <summary>The query strings the playlist was asked for, in order.</summary>
    internal System.Collections.Concurrent.ConcurrentQueue<string> ManifestQueries { get; } = new();

    internal TaskCompletionSource ImageProviderStopped { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    internal string Origin => server!.Urls.Single();

    internal async Task StartAsync()
    {
        WebApplicationBuilder builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        WebApplication app = builder.Build();
        server = app;
        app.UseWebSockets();
        app.MapGet("/api/states", () => Results.Text("""
            [{"entity_id":"camera.sample_entry","state":"idle","attributes":{"friendly_name":"Sample entry","supported_features":2}},
             {"entity_id":"camera.other","state":"idle","attributes":{"friendly_name":"Other","supported_features":2}},
             {"entity_id":"camera.third","state":"idle","attributes":{"friendly_name":"Third","supported_features":2}},
             {"entity_id":"camera.images","state":"idle","attributes":{"friendly_name":"Sample image camera","supported_features":0}}]
            """, "application/json"));
        app.Map("/api/websocket", NegotiateAsync);
        app.MapGet("/api/hls/sample/manifest.m3u8", (HttpRequest request) =>
        {
            ManifestQueries.Enqueue(request.QueryString.Value ?? "");
            return Manifest();
        });
        app.MapGet("/api/hls/sample/segment/1.m4s", () => Results.Bytes([1, 2, 3], "video/mp4"));
        app.MapGet("/api/camera_proxy/camera.sample_entry", Snapshot);
        app.MapGet("/api/camera_proxy_stream/camera.images", ImagesAsync);
        await app.StartAsync();
    }

    private async Task NegotiateAsync(HttpContext context)
    {
        using WebSocket socket = await context.WebSockets.AcceptWebSocketAsync();
        CancellationToken token = context.RequestAborted;
        await SendAsync(socket, new { type = "auth_required" }, token);
        using JsonDocument auth = await ReadAsync(socket, token);
        if (scenario == "denied" || auth.RootElement.GetProperty("access_token").GetString() != HomeAssistantFixtures.LongLivedToken)
        {
            await SendAsync(socket, new { type = "auth_invalid" }, token);
            return;
        }
        await SendAsync(socket, new { type = "auth_ok" }, token);
        using JsonDocument request = await ReadAsync(socket, token);
        if (request.RootElement.GetProperty("entity_id").GetString() is not ("camera.sample_entry" or "camera.other" or "camera.third"))
        {
            await SendAsync(socket, new { id = 1, type = "result", success = false }, token);
            return;
        }
        if (PauseStreamRequests is { } pause) await pause(token);
        string url = scenario == "foreign" ? "https://foreign.test/api/hls/sample/manifest.m3u8" : "/api/hls/sample/manifest.m3u8";
        await SendAsync(socket, new { id = 1, type = "result", success = true, result = new { url } }, token);
    }

    private IResult Manifest() => scenario switch
    {
        "offline" => Results.StatusCode(503),
        "unsafe" => Results.Text("#EXTM3U\nhttps://foreign.test/api/hls/sample/segment/1.m4s\n"),
        _ => Results.Text("\n#EXTM3U\n#EXTINF:2,\nsegment/1.m4s\n", "application/vnd.apple.mpegurl")
    };

    private IResult Snapshot(HttpRequest request)
    {
        if (request.Headers.Authorization != "Bearer " + HomeAssistantFixtures.LongLivedToken) return Results.Unauthorized();
        return scenario == "unsafe" ? Results.Text("untrusted") : Results.Bytes([1, 2, 3], "image/jpeg");
    }

    private async Task ImagesAsync(HttpContext context)
    {
        if (context.Request.Headers.Authorization != "Bearer " + HomeAssistantFixtures.LongLivedToken)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }
        context.Response.ContentType = scenario == "invalid-images" ? "text/html" : "multipart/x-mixed-replace; boundary=--frameboundary";
        if (scenario == "empty-images")
        {
            await context.Response.WriteAsync("--frameboundary--\r\n", context.RequestAborted);
            return;
        }
        if (scenario == "endless-images")
        {
            while (!context.RequestAborted.IsCancellationRequested)
            {
                await context.Response.WriteAsync("--frameboundary\r\nContent-Type: image/jpeg\r\n\r\nabc\r\n", context.RequestAborted);
                await context.Response.Body.FlushAsync(context.RequestAborted);
                await Task.Delay(50, context.RequestAborted);
            }
            return;
        }
        if (scenario == "held-images")
        {
            await context.Response.WriteAsync("--frameboundary\r\nContent-Type: image/jpeg\r\n\r\nabc\r\n--frameboundary\r\n", context.RequestAborted);
            await context.Response.Body.FlushAsync(context.RequestAborted);
            try { await Task.Delay(Timeout.InfiniteTimeSpan, context.RequestAborted); }
            catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested) { ImageProviderStopped.TrySetResult(); }
            return;
        }
        await context.Response.WriteAsync("--frameboundary\r\nContent-Type: image/jpeg\r\n\r\nabc\r\n" +
            "--frameboundary\r\nContent-Type: image/png\r\n\r\ndefg\r\n--frameboundary--\r\n", context.RequestAborted);
    }

    private static Task SendAsync(WebSocket socket, object value, CancellationToken token) =>
        socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(value)), WebSocketMessageType.Text, true, token);

    private static async Task<JsonDocument> ReadAsync(WebSocket socket, CancellationToken token)
    {
        byte[] buffer = new byte[4096];
        ValueWebSocketReceiveResult frame = await socket.ReceiveAsync(buffer.AsMemory(), token);
        return JsonDocument.Parse(buffer.AsMemory(0, frame.Count));
    }

    public async ValueTask DisposeAsync()
    {
        if (server is not null) await server.DisposeAsync();
    }
}
