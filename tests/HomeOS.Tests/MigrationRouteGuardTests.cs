using System.Net;
using System.Net.Http.Json;

namespace HomeOS.Tests;

/// <summary>Covers the anonymous MIG-14 routes with the S-M1 host and origin guard (#43).</summary>
[TestFixture]
public sealed class MigrationRouteGuardTests
{
    private const string Additions = "/api/v1/household/groceries/additions";
    private const string Commands = "/api/v1/assistant/commands";
    private const string Groceries = "/api/v1/household/groceries";

    private static readonly string[] ForeignMilk = ["Foreign milk"];
    private static readonly string[] ReboundMilk = ["Rebound milk"];
    private static readonly string[] PreviewMilk = ["Preview milk"];

    private static HttpRequestMessage Post(string route, object body, string? host = null, string? origin = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, new Uri(route, UriKind.Relative)) { Content = JsonContent.Create(body) };
        if (host is not null) request.Headers.Host = host;
        if (origin is not null) request.Headers.TryAddWithoutValidation("Origin", origin);
        return request;
    }

    private static object CommandBody() => new { text = "move lesson to friday", today = "2028-02-29" };

    private static async Task<(string Revision, string List)> CurrentList(HttpClient client)
    {
        using HttpResponseMessage response = await client.GetAsync(new Uri(Groceries, UriKind.Relative));
        return (response.Headers.ETag?.Tag ?? string.Empty, await response.Content.ReadAsStringAsync());
    }

    [Test]
    public async Task GroceryAdditionFromAForeignOriginIsForbiddenAndSavesNothing(
        [Values("http://attacker.example", "null", "http://localhost:9999")] string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        (string revision, string before) = await CurrentList(client);
        using HttpRequestMessage request = Post(Additions, new { names = ForeignMilk }, origin: origin);
        request.Headers.TryAddWithoutValidation("If-Match", revision);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);
        (_, string after) = await CurrentList(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "A grocery write from a foreign origin must be forbidden.");
            Assert.That(after, Is.EqualTo(before), "The forbidden write must not change the grocery list.");
        }
    }

    [Test]
    public async Task GroceryAdditionAndCommandWithAForeignHostAreBadRequests(
        [Values(Additions, Commands)] string route,
        [Values("attacker.example", "127.0.0.1.nip.io", "192.168.1.20:5187")] string host)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        object body = route == Additions ? new { names = ReboundMilk } : CommandBody();
        using HttpRequestMessage request = Post(route, body, host, origin: "http://" + host);
        (_, string before) = await CurrentList(client);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);
        (_, string after) = await CurrentList(client);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A foreign Host on a MIG-14 route is a DNS rebinding candidate.");
            Assert.That(after, Is.EqualTo(before), "A rejected request must not change the grocery list.");
        }
    }

    [Test]
    public async Task CommandFromAForeignOriginIsForbidden([Values("http://attacker.example", "null")] string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        using HttpRequestMessage request = Post(Commands, CommandBody(), origin: origin);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "The command endpoint returns appointment drafts and must refuse foreign origins.");
    }

    [Test]
    public async Task ConfiguredPreviewOriginAndSameOriginStillReachTheMigrationRoutes(
        [Values("http://127.0.0.1:5188", "http://localhost:5188", "http://localhost")] string origin)
    {
        // Arrange
        await using var app = new IsolatedHost();
        using HttpClient client = app.CreateClient();
        (string revision, _) = await CurrentList(client);
        using HttpRequestMessage addition = Post(Additions, new { names = PreviewMilk }, "localhost", origin);
        addition.Headers.TryAddWithoutValidation("If-Match", revision);
        using HttpRequestMessage command = Post(Commands, CommandBody(), "localhost", origin);

        // Act
        using HttpResponseMessage added = await client.SendAsync(addition);
        using HttpResponseMessage asked = await client.SendAsync(command);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(added.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The preview origin must keep adding groceries.");
            Assert.That(asked.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The preview origin must keep reaching the command endpoint.");
        }
    }
}
