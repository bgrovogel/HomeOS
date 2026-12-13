using System.Buffers.Binary;

namespace HomeOS.Api;

internal static class ProfilePhoto
{
    private const string Prefix = "data:image/jpeg;base64,";
    private const int MaxEncodedLength = 175_000;

    internal static byte[]? Decode(string? value)
    {
        if (value is null || value.Length > MaxEncodedLength || !value.StartsWith(Prefix, StringComparison.Ordinal))
            return null;

        ReadOnlySpan<char> encoded = value.AsSpan(Prefix.Length);
        byte[] bytes = new byte[encoded.Length / 4 * 3];
        if (!Convert.TryFromBase64Chars(encoded, bytes, out int written)) return null;
        ReadOnlySpan<byte> image = bytes.AsSpan(0, written);
        return IsBoundedJpeg(image) ? image.ToArray() : null;
    }

    private static bool IsBoundedJpeg(ReadOnlySpan<byte> image) =>
        image.Length >= 12 && image.StartsWith(new byte[] { 0xff, 0xd8 })
        && image.EndsWith(new byte[] { 0xff, 0xd9 }) && HasBoundedFrame(image[2..]);

    private static bool HasBoundedFrame(ReadOnlySpan<byte> segments)
    {
        while (segments.Length >= 4)
        {
            if (segments[0] != 0xff || segments[1] is 0xda or 0xd9) return false;
            if (segments[1] == 0xff)
            {
                segments = segments[1..];
                continue;
            }

            int length = BinaryPrimitives.ReadUInt16BigEndian(segments[2..]);
            if (length < 2 || length > segments.Length - 2) return false;
            if (segments[1] is 0xc0 or 0xc1 or 0xc2) return HasBoundedDimensions(segments.Slice(2, length));
            segments = segments[(2 + length)..];
        }

        return false;
    }

    private static bool HasBoundedDimensions(ReadOnlySpan<byte> frame)
    {
        if (frame.Length < 8) return false;
        int height = BinaryPrimitives.ReadUInt16BigEndian(frame[3..]);
        int width = BinaryPrimitives.ReadUInt16BigEndian(frame[5..]);
        return height is > 0 and <= 512 && width is > 0 and <= 512;
    }
}
