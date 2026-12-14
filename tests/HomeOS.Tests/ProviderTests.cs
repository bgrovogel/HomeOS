using Microsoft.AspNetCore.DataProtection;
using System.Net;
using System.Net.Http.Json;
using System.Text;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ProviderTests
{
    private static readonly Uri Route = new("/api/v1/calendar/feeds", UriKind.Relative);
    private const string Secret = "synthetic-unique-private-url";
    private static readonly object Request = new { provider = "Apple", owner = "Jordan", url = $"webcal://p01-caldav.icloud.com/published/2/{Secret}" };

    private sealed class FakeTransport : HttpMessageHandler
    {
        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;
        public TaskCompletionSource<Uri> Contacted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Contacted.TrySetResult(request.RequestUri!);
            var result = new HttpResponseMessage(Status)
            {
                Content = new StringContent("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR", Encoding.UTF8, "text/calendar")
            };
            return Task.FromResult(result);
        }
    }

    [Test]
    public async Task LocalSubscriptionsAreProtectedReloadedAndHouseholdScoped()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-feed-");
        string database = Path.Combine(root.FullName, "calendar.db");
        string household = Guid.NewGuid().ToString();
        using var first = new FakeTransport();
        using var second = new FakeTransport();
        var keys = new EphemeralDataProtectionProvider();
        try
        {
            await using (var app = new IsolatedHost("Local", database, household, first, keys))
            {
                using HttpClient client = app.CreateClient();
                using HttpResponseMessage response = await client.PostAsJsonAsync(Route, Request);
                Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Created),
                    "A valid provider link should be created.");
            }

            // Act
            byte[] bytes = await File.ReadAllBytesAsync(database);
            await using var reopened = new IsolatedHost("Local", database, household, second, keys);
            using HttpClient reader = reopened.CreateClient();
            Uri address = await second.Contacted.Task.WaitAsync(TimeSpan.FromSeconds(5));
            string listing = await reader.GetStringAsync(Route);
            await using var other = new IsolatedHost("Local", database, Guid.NewGuid().ToString(), second, keys);
            using HttpClient outsider = other.CreateClient();
            string hidden = await outsider.GetStringAsync(Route);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(Encoding.UTF8.GetString(bytes), Does.Not.Contain(Secret),
                    "The persisted SQLite bytes should not contain the private feed credential.");
                Assert.That(listing, Does.Contain("Jordan").And.Not.Contain(Secret),
                    "The restarted preview should list the owner without exposing the private credential.");
                Assert.That(address.Scheme, Is.EqualTo("https"), "The provider should be read over HTTPS.");
                Assert.That(hidden, Is.EqualTo("[]"), "The imported events should remain hidden for an unrelated owner.");
            }
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task FailedFirstDownloadDoesNotRegisterOrEchoLink()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-failed-feed-");
        using var handler = new FakeTransport { Status = HttpStatusCode.ServiceUnavailable };
        try
        {
            await using var app = new IsolatedHost("Hybrid", Path.Combine(root.FullName, "test.db"), Guid.NewGuid().ToString(), handler);
            using HttpClient client = app.CreateClient();

            // Act
            using HttpResponseMessage response = await client.PostAsJsonAsync(Route, Request);
            string body = await response.Content.ReadAsStringAsync();
            string listing = await client.GetStringAsync(Route);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadGateway),
                    "A provider fetch failure should surface as Bad Gateway.");
                Assert.That(body, Does.Not.Contain(Secret),
                    "The provider error response should omit the private credential.");
                Assert.That(listing, Is.EqualTo("[]"), "A failed provider fetch should leave no subscription behind.");
            }
        }
        finally { root.Delete(true); }
    }
}
