using System.Buffers.Binary;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;

namespace HomeOS.Api;

/// <summary>Converts provider multipart content to bounded binary camera frames.</summary>
internal static class CameraImageFrames
{
    private const int MaxFrameBytes = 4 * 1024 * 1024;
    internal static readonly TimeSpan IdleTimeout = TimeSpan.FromSeconds(12);

    internal static async Task CopyAsync(HttpResponse output, HttpContent content, Func<bool> mayWrite, CancellationTokenSource stop)
    {
        string boundary = ImageBoundary(content.Headers.ContentType?.ToString());
        await using Stream input = await content.ReadAsStreamAsync(stop.Token);
        var reader = new MultipartReader(boundary, input) { BodyLengthLimit = MaxFrameBytes, HeadersLengthLimit = 4096 };
        await WriteImageFramesAsync(output, reader, mayWrite, stop);
    }

    private static string ImageBoundary(string? header)
    {
        if (!MediaTypeHeaderValue.TryParse(header, out MediaTypeHeaderValue? content) ||
            !content.MediaType.Equals("multipart/x-mixed-replace", StringComparison.OrdinalIgnoreCase) ||
            HeaderUtilities.RemoveQuotes(content.Boundary).Value is not { Length: > 0 and <= 70 } boundary)
            throw new InvalidDataException("Invalid camera image stream.");
        // Home Assistant advertises the complete delimiter for its still-image stream.
        return boundary == "--frameboundary" ? "frameboundary" : boundary;
    }

    private static async Task WriteImageFramesAsync(HttpResponse output, MultipartReader reader,
        Func<bool> mayWrite, CancellationTokenSource stop)
    {
        byte[] header = new byte[5];
        while (mayWrite())
        {
            stop.CancelAfter(IdleTimeout);
            if (await reader.ReadNextSectionAsync(stop.Token) is not { } section) return;
            header[0] = section.ContentType switch
            {
                "image/jpeg" => 1,
                "image/png" => 2,
                _ => throw new InvalidDataException("Unsupported camera frame.")
            };
            using var frame = new MemoryStream();
            await section.Body.CopyToAsync(frame, stop.Token);
            if (frame.Length == 0) throw new InvalidDataException("Empty camera frame.");
            if (!mayWrite()) return;
            BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(1), (int)frame.Length);
            if (!output.HasStarted) output.ContentType = "application/octet-stream";
            await output.Body.WriteAsync(header, stop.Token);
            await output.Body.WriteAsync(frame.GetBuffer().AsMemory(0, (int)frame.Length), stop.Token);
            await output.Body.FlushAsync(stop.Token);
        }
    }

}