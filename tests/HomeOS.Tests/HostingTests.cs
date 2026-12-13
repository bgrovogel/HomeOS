using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HostingTests
{
    private static readonly Uri Agenda = new("/api/v1/calendar/agenda?day=2028-02-29", UriKind.Relative);
    private static readonly Uri Events = new("/api/v1/calendar/appointments", UriKind.Relative);
    private static readonly Uri Capabilities = new("/api/v1/capabilities", UriKind.Relative);



    [TestCase("Development", true)]
    [TestCase("Cloud", false)]
    public async Task OnlyDevelopmentExposesSampleCalendar(string profile, bool available)
    {
        // Arrange
        await using var app = new IsolatedHost(profile);
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(Agenda);
        using JsonDocument? metadata = await client.GetFromJsonAsync<JsonDocument>(Capabilities);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(available ? HttpStatusCode.OK : HttpStatusCode.NotFound));
        Assert.That(metadata!.RootElement.GetProperty("profile").GetString(), Is.EqualTo(profile));
        Assert.That(metadata.RootElement.GetProperty("calendar").GetBoolean(), Is.EqualTo(available));
    }

    [TestCase("Local")]
    [TestCase("Hybrid")]
    public async Task DurableCalendarSurvivesRestartsAndIsolatesHouseholds(string profile)
    {
        // Arrange
        DirectoryInfo directory = Directory.CreateTempSubdirectory("homeos-db-");
        string path = Path.Combine(directory.FullName, "test.db");
        string household = Guid.NewGuid().ToString();
        try
        {
            Uri location;
            string tag;
            await using (var first = new IsolatedHost(profile, path, household))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage created = await client.PostAsJsonAsync(Events, new { name = "Breakfast", person = "Family", day = "2028-02-29", repeat = "Daily" });
                Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created));
                location = created.Headers.Location!;
                tag = created.Headers.ETag!.Tag;
            }

            // Act
            await using var reopened = new IsolatedHost(profile, path, household);
            await using var other = new IsolatedHost(profile, path, Guid.NewGuid().ToString());
            using HttpClient reader = reopened.CreateClient();
            using HttpClient outsider = other.CreateClient();
            using HttpResponseMessage saved = await reader.GetAsync(location);
            using HttpResponseMessage inaccessible = await outsider.GetAsync(location);
            using JsonDocument? list = await reader.GetFromJsonAsync<JsonDocument>(Agenda);
            using JsonDocument? empty = await outsider.GetFromJsonAsync<JsonDocument>(Agenda);

            // Assert
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(saved.Headers.ETag!.Tag, Is.EqualTo(tag));
            Assert.That(inaccessible.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
            Assert.That(list!.RootElement.GetArrayLength(), Is.EqualTo(1));
            Assert.That(empty!.RootElement.GetArrayLength(), Is.Zero);
        }
        finally
        {
            directory.Delete(true);
        }
    }

    [TestCase("Unexpected")]
    [TestCase("Local")]
    [TestCase("Hybrid")]
    public async Task IncompleteConfigurationFailsClosed(string profile)
    {
        // Arrange
        await using var app = new IsolatedHost(profile);

        // Act
        void Start() => app.CreateClient().Dispose();

        // Assert
        Assert.That(Start, Throws.InvalidOperationException.With.Message.Contains("HomeOS"));
    }
}
