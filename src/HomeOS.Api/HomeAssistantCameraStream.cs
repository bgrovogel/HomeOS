using System.Net.WebSockets;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Negotiates a Home Assistant camera stream on the server-side connection.</summary>
internal sealed class HomeAssistantCameraStream(HomeAssistantTransport transport)
{
    internal async Task<Uri> OpenAsync(HomeAssistantLink link, string entity, string bearer, CancellationToken token)
    {
        var origin = new Uri(link.Url);
        var target = new UriBuilder(origin)
        {
            Scheme = origin.Scheme == Uri.UriSchemeHttps ? "wss" : "ws",
            Port = origin.Port,
            Path = "/api/websocket"
        };
        using var invoker = new HttpMessageInvoker(transport.Handler, disposeHandler: false);
        using var socket = new ClientWebSocket();
        await socket.ConnectAsync(target.Uri, invoker, token);
        using JsonDocument required = await ReadAsync(socket, token);
        if (Type(required) != "auth_required") throw new InvalidDataException("Unexpected camera authentication response.");
        await WriteAsync(socket, new { type = "auth", access_token = bearer }, token);
        using JsonDocument signedIn = await ReadAsync(socket, token);
        if (Type(signedIn) != "auth_ok") throw new InvalidDataException("The camera provider declined the account.");
        await WriteAsync(socket, new { id = 1, type = "camera/stream", entity_id = entity, format = "hls" }, token);
        using JsonDocument response = await ReadAsync(socket, token);
        JsonElement root = response.RootElement;
        if (Type(response) != "result" || !root.TryGetProperty("success", out JsonElement success) ||
            success.ValueKind != JsonValueKind.True || !root.TryGetProperty("result", out JsonElement result) ||
            !result.TryGetProperty("url", out JsonElement url) || url.GetString() is not { } location)
            throw new InvalidDataException("Home Assistant did not open an HLS stream.");
        Uri playlist = CameraPlaylist.Resolve(location, origin, "/api/hls/");
        if (!playlist.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Home Assistant did not return a playlist.");
        return playlist;
    }

    private static string? Type(JsonDocument message) =>
        message.RootElement.TryGetProperty("type", out JsonElement type) ? type.GetString() : null;

    private static Task WriteAsync(ClientWebSocket socket, object message, CancellationToken token) =>
        socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(message)), WebSocketMessageType.Text, true, token);

    private static async Task<JsonDocument> ReadAsync(ClientWebSocket socket, CancellationToken token)
    {
        byte[] buffer = new byte[32_768];
        int count = 0;
        while (count < buffer.Length)
        {
            ValueWebSocketReceiveResult result = await socket.ReceiveAsync(buffer.AsMemory(count), token);
            if (result.MessageType != WebSocketMessageType.Text) break;
            count += result.Count;
            if (result.EndOfMessage) return JsonDocument.Parse(buffer.AsMemory(0, count));
        }
        throw new InvalidDataException("Invalid Home Assistant camera response.");
    }
}
