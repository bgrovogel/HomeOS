using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CameraPlaylistTests
{
    private static readonly Uri Manifest = new("https://ha.test:8123/api/hls/synthetic/master.m3u8");

    [Test]
    public void RewritesPlaylistAndInitializationWithoutReturningProviderLinks()
    {
        // Arrange
        const string original = "\uFEFF\n#EXTM3U\n#EXT-X-MAP:URI=\"init.mp4?authSig=synthetic\"\npart.m4s\n";

        // Act
        string output = CameraPlaylist.Rewrite(original, Manifest, "/api/hls/synthetic/", uri => "/relay/" + uri.Segments[^1]);

        // Assert
        Assert.That(output, Is.EqualTo("#EXTM3U\n#EXT-X-MAP:URI=\"/relay/init.mp4\"\n/relay/part.m4s\n"),
            "Every playable reference is replaced by a local path.");
    }

    [TestCase("https://other.test/api/hls/synthetic/segment.m4s")]
    [TestCase("/api/hls/another/segment.m4s")]
    [TestCase("../../states")]
    [TestCase("segment.m4s#private")]
    [TestCase("segment.html")]
    [TestCase("#EXT-X-MAP:URI =\"init.mp4\"")]
    [TestCase("#EXT-X-MAP:URI=init.mp4")]
    public void RefusesReferencesOutsideTheSelectedStream(string reference)
    {
        // Arrange
        string playlist = "#EXTM3U\n" + reference;

        // Act
        Action rewrite = () => CameraPlaylist.Rewrite(playlist, Manifest, "/api/hls/synthetic/", _ => "/relay/mapped");

        // Assert
        Assert.That(rewrite, Throws.TypeOf<InvalidDataException>(), "Unsafe references must never be proxied.");
    }
}
