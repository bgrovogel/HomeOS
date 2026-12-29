using System.Security.Cryptography;

namespace HomeOS.Api;

/// <summary>Owns the opaque media references and idle deadline of one camera relay.</summary>
internal sealed class CameraPilotStreamLease(HomeAssistantLink link, DateTimeOffset expires, CancellationTokenSource? imageStop = null)
{
    // Low-delay playlists name many short parts; this keeps well over one playlist's worth.
    private const int ResourceLimit = 600;
    private const string MediaPath = "/api/v1/camera-pilot/media/";
    internal HomeAssistantLink Link { get; } = link;
    internal DateTimeOffset Expires { get; set; } = expires;
    internal string? Prefix { get; set; }
    internal bool Revoked { get; set; }
    internal CancellationTokenSource? ImageStop { get; } = imageStop;
    internal TaskCompletionSource? ImageClosed { get; } =
        imageStop is null ? null : new(TaskCreationOptions.RunContinuationsAsynchronously);
    internal Dictionary<string, Uri> Resources { get; } = [];
    private readonly Queue<string> issued = [];

    internal string Remember(Uri resource)
    {
        foreach ((string key, Uri value) in Resources)
        {
            if (value == resource) return MediaPath + key;
        }
        // Only media is forgotten, oldest first. A player polls one playlist address for as long as the view is open.
        // A dictionary reuses freed slots, so the queue is what knows which reference is oldest.
        bool media = !resource.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase);
        if (media && issued.Count >= ResourceLimit) Resources.Remove(issued.Dequeue());
        string id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(18));
        Resources.Add(id, resource);
        if (media) issued.Enqueue(id);
        return MediaPath + id;
    }
}
