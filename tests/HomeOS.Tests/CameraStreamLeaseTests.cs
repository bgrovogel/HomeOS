using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CameraStreamLeaseTests
{
    [Test]
    public void TheNewestMediaStaysReachableOnALongStream()
    {
        // Arrange
        CameraPilotStreamLease lease = new(new HomeAssistantLink("http://home.test", "token", null), DateTimeOffset.MaxValue);
        string[] issued = [];

        // Act
        issued = [.. Enumerable.Range(0, 2000).Select(number => lease.Remember(new Uri($"http://home.test/api/hls/a/{number}.m4s")))];

        // Assert
        Assert.That(issued[^100..].Count(path => lease.Resources.ContainsKey(path[(path.LastIndexOf('/') + 1)..])), Is.EqualTo(100),
            "A player must be able to fetch what the latest playlist named.");
    }
}
