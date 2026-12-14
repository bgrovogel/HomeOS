using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HomeAssistantTargetTests
{
    private static readonly Uri Connection = new("/api/v1/devices/connection", UriKind.Relative);

    [TestCase("http://169.254.169.254")]
    [TestCase("http://169.254.1.1:8123")]
    [TestCase("http://0xA9FEA9FE")]
    [TestCase("http://[fd00:ec2::254]")]
    [TestCase("http://[fe80::1]:8123")]
    [TestCase("http://[::ffff:169.254.169.254]")]
    [TestCase("http://metadata.google.internal")]
    [TestCase("http://Metadata.Google.Internal.:80")]
    [TestCase("http://0.0.0.0:8123")]
    [TestCase("http://[::]:8123")]
    [TestCase("http://255.255.255.255")]
    [TestCase("http://224.0.0.1")]
    public async Task CloudMetadataAndLinkLocalTargetsAreRefused(string url)
    {
        // Arrange
        var fake = new FakeHomeAssistant();
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PutAsJsonAsync(Connection, new { url, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp = true });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Metadata, link-local and unroutable targets are never valid Home Assistant servers.");
            Assert.That(fake.Requests, Is.Empty, "A refused target must not be contacted.");
        }
    }

    [TestCase("http://192.168.0.200:8123")]
    [TestCase("http://10.1.2.3:8123")]
    [TestCase("http://172.16.4.5:8123")]
    [TestCase("http://homeassistant.local:8123")]
    [TestCase("https://home.example", false)]
    [TestCase("http://[fd12:3456::10]:8123")]
    [TestCase("http://127.0.0.1:18123", false)]
    [TestCase("http://localhost:8123", false)]
    public async Task HomeNetworkTargetsStillLink(string url, bool confirmUnencryptedHttp = true)
    {
        // Arrange
        var fake = new FakeHomeAssistant { Unreachable = true };
        await using var app = new HomeAssistantHost(fake);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PutAsJsonAsync(Connection, new { url, token = HomeAssistantFixtures.LongLivedToken, confirmUnencryptedHttp });

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Home Assistant lives on the LAN, so private and local addresses stay allowed.");
    }

    [TestCase("http://169.254.169.254")]
    [TestCase("http://metadata.google.internal")]
    public void ConfiguredServerRefusesMetadataTargets(string url)
    {
        // Arrange
        string? configured = url;

        // Act
        Action start = () => HomeAssistantAccount.ServerOrigin(configured);

        // Assert
        Assert.That(start, Throws.InvalidOperationException, "A configured server must not point at a metadata endpoint.");
    }

    [TestCase("127.0.0.1")]
    [TestCase("localhost")]
    public async Task TransportConnectsToLocalAddressesAndNeverToMetadata(string host)
    {
        // Arrange
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        Task serve = Task.Run(async () =>
        {
            using TcpClient peer = await listener.AcceptTcpClientAsync();
            NetworkStream stream = peer.GetStream();
            byte[] buffer = new byte[2048];
            _ = await stream.ReadAsync(buffer);
            await stream.WriteAsync(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok"));
        });
        using var transport = new HttpClient(new SocketsHttpHandler { ConnectCallback = HomeAssistantTarget.ConnectAsync });

        // Act
        string body = await transport.GetStringAsync(new Uri($"http://{host}:{port}/"));
        Func<Task> metadata = () => transport.GetStringAsync(new Uri("http://169.254.169.254/latest/meta-data/"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(body, Is.EqualTo("ok"), "A local Home Assistant address connects normally.");
            Assert.That(metadata, Throws.InstanceOf<HttpRequestException>(), "The transport refuses to connect to a metadata address.");
        }
        await serve;
    }

    [Test]
    public void ResolvedAddressesNeverIncludeARefusedTarget()
    {
        // Arrange
        IPAddress[] rebound = [IPAddress.Parse("192.168.0.200"), IPAddress.Parse("169.254.169.254")];
        IPAddress[] safe = [IPAddress.Parse("192.168.0.200"), IPAddress.Parse("fd12::10")];

        // Act
        Action refused = () => HomeAssistantTarget.Allowed(rebound);
        IPAddress[] chosen = HomeAssistantTarget.Allowed(safe);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(refused, Throws.InstanceOf<HttpRequestException>(), "A name that resolves to any metadata address is refused at connect time.");
            Assert.That(chosen, Is.EqualTo(safe), "A name that resolves only to LAN addresses keeps every address to try.");
        }
    }
}
