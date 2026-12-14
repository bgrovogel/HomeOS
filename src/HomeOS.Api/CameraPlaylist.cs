using System.Text.RegularExpressions;

namespace HomeOS.Api;

/// <summary>Confines upstream HLS references to the stream issued by Home Assistant.</summary>
internal static partial class CameraPlaylist
{
    private static readonly string[] Extensions = [".m3u8", ".m4s", ".mp4", ".ts", ".aac"];
    private static readonly HashSet<string> Tags = new(StringComparer.Ordinal)
    {
        "#EXTM3U", "#EXTINF", "#EXT-X-VERSION", "#EXT-X-STREAM-INF", "#EXT-X-INDEPENDENT-SEGMENTS",
        "#EXT-X-MEDIA", "#EXT-X-MAP", "#EXT-X-TARGETDURATION", "#EXT-X-MEDIA-SEQUENCE",
        "#EXT-X-DISCONTINUITY-SEQUENCE", "#EXT-X-DISCONTINUITY", "#EXT-X-PROGRAM-DATE-TIME",
        "#EXT-X-PART-INF", "#EXT-X-PART", "#EXT-X-PRELOAD-HINT", "#EXT-X-SERVER-CONTROL",
        "#EXT-X-RENDITION-REPORT", "#EXT-X-SKIP", "#EXT-X-ENDLIST", "#EXT-X-START",
        "#EXT-X-GAP", "#EXT-X-PLAYLIST-TYPE", "#EXT-X-BYTERANGE"
    };

    internal static Uri Resolve(string reference, Uri relativeTo, string streamPrefix)
    {
        if (!Uri.TryCreate(relativeTo, reference, out Uri? uri) ||
            !string.Equals(uri.GetLeftPart(UriPartial.Authority), relativeTo.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("provider origin");
        if (!uri.AbsolutePath.StartsWith(streamPrefix, StringComparison.Ordinal))
            throw new InvalidDataException("stream prefix");
        if (uri.Fragment.Length != 0 || uri.UserInfo.Length != 0 || uri.AbsolutePath.Contains('%', StringComparison.Ordinal))
            throw new InvalidDataException("URL shape");
        if (!Extensions.Contains(Path.GetExtension(uri.AbsolutePath), StringComparer.OrdinalIgnoreCase))
            throw new InvalidDataException("media extension");
        return uri;
    }

    internal static string Rewrite(string playlist, Uri source, string streamPrefix, Func<Uri, string> relay)
    {
        playlist = playlist.TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
        if (!playlist.StartsWith("#EXTM3U", StringComparison.Ordinal))
            throw new InvalidDataException("The provider did not return an HLS manifest.");

        string RewriteLine(string line) =>
            line.Length == 0 ? line :
            line.StartsWith('#') ? RewriteTag(line) :
            relay(Resolve(line, source, streamPrefix));

        string RewriteTag(string line)
        {
            string tag = line.Split(':', 2)[0];
            if (tag is "#EXT-X-DEFINE" or "#EXT-X-KEY") throw new InvalidDataException("Unsupported camera playlist feature.");
            if (!Tags.Contains(tag)) return "";
            if (PotentialResourceAttribute().Count(line) != ResourceAttribute().Count(line))
                throw new InvalidDataException("noncanonical HLS resource attribute");
            return ResourceAttribute().Replace(line, match =>
                $"URI=\"{relay(Resolve(match.Groups[1].Value, source, streamPrefix))}\"");
        }

        return string.Join('\n', playlist.Split('\n').Select(line => RewriteLine(line.Trim())));
    }

    [GeneratedRegex(@"[A-Za-z0-9-]*URI\s*=", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex PotentialResourceAttribute();

    [GeneratedRegex("URI=\"([^\"]+)\"", RegexOptions.CultureInvariant)]
    private static partial Regex ResourceAttribute();
}
