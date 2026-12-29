using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;
using System.Net;

namespace HomeOS.Tests;

/// <summary>Every mapped write route, including ones added later, must sit behind the host and origin guard (#60).</summary>
[TestFixture]
public sealed class WriteRouteGuardTests
{
    private static readonly string[] ReadMethods = ["GET", "HEAD", "OPTIONS"];

    private string _folder = "";

    [SetUp]
    public void CreateFolder() => _folder = Directory.CreateTempSubdirectory("homeos-guard-").FullName;

    [TearDown]
    public void DeleteFolder()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(_folder, true);
    }

    private static (HttpMethod Method, Uri Path)[] WriteRoutes(IServiceProvider services) =>
        services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .SelectMany(endpoint => (endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? [])
                .Except(ReadMethods, StringComparer.OrdinalIgnoreCase)
                .Select(method => (new HttpMethod(method), Example(endpoint.RoutePattern))))
            .ToArray();

    private static Uri Example(RoutePattern pattern) =>
        new("/" + string.Join('/', pattern.PathSegments.Select(segment =>
            string.Concat(segment.Parts.Select(part => part is RoutePatternLiteralPart literal ? literal.Content : "sample")))),
            UriKind.Relative);

    private static async Task<string[]> Answers(HttpClient client, (HttpMethod Method, Uri Path)[] routes, string? host, string origin)
    {
        List<string> answers = [];
        foreach ((HttpMethod method, Uri path) in routes)
        {
            using HttpRequestMessage request = new(method, path);
            if (host is not null) request.Headers.Host = host;
            request.Headers.TryAddWithoutValidation("Origin", origin);
            using HttpResponseMessage response = await client.SendAsync(request);
            answers.Add($"{method} {path} {(int)response.StatusCode}");
        }

        return answers.ToArray();
    }

    [Test]
    public async Task EveryWriteRouteRefusesAForeignOriginAndHost([Values("Development", "Local")] string profile)
    {
        // Arrange
        bool local = profile == "Local";
        await using IsolatedHost app = new(
            profile,
            local ? Path.Combine(_folder, "homeos.db") : null,
            local ? Guid.NewGuid().ToString() : null);
        await using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> piloted = app.WithWebHostBuilder(builder => builder.UseSetting("HomeOS:CameraPilot:Enabled", "true"));
        using HttpClient client = piloted.CreateClient();
        (HttpMethod Method, Uri Path)[] routes = WriteRoutes(piloted.Services);

        // Act
        string[] foreignOrigin = await Answers(client, routes, null, "http://attacker.example");
        string[] foreignHost = await Answers(client, routes, "attacker.example", "http://attacker.example");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(routes, Has.Length.GreaterThan(20), "The write routes should have been discovered.");
            Assert.That(foreignOrigin, Has.All.EndsWith(" 403"), "Every write route should forbid a foreign origin.");
            Assert.That(foreignHost, Has.All.EndsWith(" 400"), "Every write route should refuse a foreign host.");
        }
    }
}
