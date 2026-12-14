using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class ProfileApiTests
{
    private const string SyntheticPhoto = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxqiiivuz+VD//2Q==";
    private static readonly Uri Profiles = new("/api/v1/household/profiles", UriKind.Relative);
    private static readonly Uri Capabilities = new("/api/v1/capabilities", UriKind.Relative);

    [Test]
    public async Task CreatesProfileWithStableIdentityAndMakesItAvailableToCalendar()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-profile-");
        string database = Path.Combine(folder.FullName, "profiles.db");
        string household = Guid.NewGuid().ToString();

        try
        {
            // Act
            string id;
            await using (IsolatedHost first = new("Local", database, household))
            {
                using HttpClient client = first.CreateClient();
                using HttpResponseMessage created = await client.PostAsJsonAsync(Profiles, new { name = "Taylor" });
                Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created), "A valid profile should be created through the household API.");
                using JsonDocument? body = await created.Content.ReadFromJsonAsync<JsonDocument>();
                id = body!.RootElement.GetProperty("id").GetString()!;
            }

            await using IsolatedHost reopened = new("Local", database, household);
            await using IsolatedHost outsider = new("Local", database, Guid.NewGuid().ToString());
            using HttpClient reader = reopened.CreateClient();
            using HttpClient otherHousehold = outsider.CreateClient();
            using JsonDocument? members = await reader.GetFromJsonAsync<JsonDocument>(Profiles);
            using JsonDocument? capabilities = await reader.GetFromJsonAsync<JsonDocument>(Capabilities);
            string otherProfiles = await otherHousehold.GetStringAsync(Profiles);
            JsonElement taylor = members!.RootElement.EnumerateArray().Single(profile => profile.GetProperty("name").GetString() == "Taylor");

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(taylor.GetProperty("id").GetString(), Is.EqualTo(id).And.Not.Empty, "The profile identifier must survive restarting the API.");
                Assert.That(capabilities!.RootElement.GetProperty("owners").ToString(), Does.Contain("Taylor"), "The calendar must offer the newly created person.");
                Assert.That(otherProfiles, Does.Not.Contain("Taylor"), "Another household must not see the profile in the same database.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [TestCase("sam", HttpStatusCode.Conflict)]
    [TestCase("family", HttpStatusCode.BadRequest)]
    [TestCase("Everyone", HttpStatusCode.BadRequest)]
    [TestCase("", HttpStatusCode.BadRequest)]
    [TestCase("A name longer than the supported thirty-five characters", HttpStatusCode.BadRequest)]
    public async Task RejectsDuplicateAndReservedNames(string name, HttpStatusCode expected)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.PostAsJsonAsync(Profiles, new { name });

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(expected), "Invalid and duplicate names must leave the profile catalog unchanged.");
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task SavesAndRemovesAProfilePhotoThroughItsStableId(bool shared)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(Profiles, new { name = "Morgan" });
        string path = shared ? "/api/v1/household/profiles/family" : created.Headers.Location!.OriginalString;
        Uri photo = new(path + "/photo", UriKind.Relative);
        byte[] fixture = Convert.FromBase64String(SyntheticPhoto);

        // Act
        using HttpResponseMessage saved = await client.PutAsJsonAsync(photo, new { photo = "data:image/jpeg;base64," + SyntheticPhoto });
        using HttpResponseMessage loaded = await client.GetAsync(photo);
        byte[] picture = await loaded.Content.ReadAsByteArrayAsync();
        using HttpResponseMessage removed = await client.PutAsJsonAsync(photo, new { photo = (string?)null });
        using HttpResponseMessage after = await client.GetAsync(photo);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A valid JPEG should be saved against the profile ID.");
            Assert.That(loaded.Content.Headers.ContentType?.MediaType, Is.EqualTo("image/jpeg"), "An uploaded photo must be served with its image content type.");
            Assert.That(picture, Is.EqualTo(fixture), "Reading a saved photo should return the original JPEG bytes.");
            Assert.That(loaded.Headers.CacheControl?.NoStore, Is.True, "The browser should not keep a reusable copy of a private profile photo.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Clearing a profile photo should succeed.");
            Assert.That(after.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Removing a picture should leave the profile without a photo.");
        }
    }

    [TestCase("data:image/svg+xml;base64,PHN2Zy8+")]
    [TestCase("data:image/jpeg;base64,AAECAwQ=")]
    [TestCase("data:image/jpeg;base64,%%%%%%")]
    public async Task RefusesUnsupportedOrMalformedPhotos(string value)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri photo = new("/api/v1/household/profiles/family/photo", UriKind.Relative);

        // Act
        using HttpResponseMessage response = await client.PutAsJsonAsync(photo, new { photo = value });

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The photo endpoint should reject other media and invalid JPEG data.");
    }

    [Test]
    public async Task MissingProfileDoesNotCreateAPhotoRecord()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri photo = new("/api/v1/household/profiles/missing/photo", UriKind.Relative);

        // Act
        using HttpResponseMessage saved = await client.PutAsJsonAsync(photo, new { photo = "data:image/jpeg;base64," + SyntheticPhoto });
        using HttpResponseMessage loaded = await client.GetAsync(photo);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "A photo cannot be assigned to a missing profile.");
            Assert.That(loaded.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "An unknown profile must have no accessible photo.");
        }
    }

    [Test]
    public void RejectsPhotosOverTheDimensionAndPayloadLimits()
    {
        // Arrange
        byte[] oversized = Convert.FromBase64String(SyntheticPhoto);
        int marker = oversized.AsSpan().IndexOf(new byte[] { 0xff, 0xc0 });
        oversized[marker + 5] = 3;
        string tooTall = "data:image/jpeg;base64," + Convert.ToBase64String(oversized);
        string tooLarge = "data:image/jpeg;base64," + new string('A', 175_000);

        // Act
        byte[]? wrongDimensions = HomeOS.Api.ProfilePhoto.Decode(tooTall);
        byte[]? excessivePayload = HomeOS.Api.ProfilePhoto.Decode(tooLarge);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(wrongDimensions, Is.Null, "JPEG dimensions must stay within the supported avatar size.");
            Assert.That(excessivePayload, Is.Null, "Oversized uploads must be rejected before decoding.");
        }
    }

    [Test]
    public async Task RenameAndRemovalKeepAppointmentsAndLinkedCalendars()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(Profiles, new { name = "Nico" });
        Uri profile = new(created.Headers.Location!.OriginalString, UriKind.Relative);
        using HttpResponseMessage appointment = await client.PostAsJsonAsync(
            new Uri("/api/v1/calendar/appointments", UriKind.Relative),
            new { name = "Library", person = "Nico", day = "2028-02-29", repeat = "None" });
        Uri appointmentPath = new(appointment.Headers.Location!.OriginalString, UriKind.Relative);
        using HttpResponseMessage feed = await client.PostAsJsonAsync(
            new Uri("/api/v1/calendar/feeds", UriKind.Relative),
            new { provider = "Apple", owner = "Nico", url = "https://icloud.com/calendar/profile-test" });

        // Act
        using HttpResponseMessage renamed = await client.PutAsJsonAsync(profile, new { name = "Reese" });
        string renamedAgenda = await client.GetStringAsync(AgendaFor("Reese"));
        string oldAgenda = await client.GetStringAsync(AgendaFor("Nico"));
        string member = await client.GetStringAsync(profile);
        using HttpResponseMessage removed = await client.DeleteAsync(profile);
        string familyAgenda = await client.GetStringAsync(AgendaFor("Family"));
        string eventDetails = await client.GetStringAsync(appointmentPath);
        using HttpResponseMessage missing = await client.GetAsync(profile);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(feed.StatusCode, Is.EqualTo(HttpStatusCode.Created), "The synthetic linked calendar should be available for reassignment.");
            Assert.That(renamed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The owner should be renameable.");
            Assert.That(member, Does.Contain("Reese"), "The original stable profile ID should resolve to the new name.");
            Assert.That(renamedAgenda, Does.Contain("Library").And.Contain("Sample appointment"), "Renaming should transfer saved events and already cached calendar occurrences.");
            Assert.That(oldAgenda, Does.Not.Contain("Library").And.Not.Contain("Sample appointment"), "The old name should no longer own the reassigned events.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The household profile should be removable.");
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "The removed profile's public record should disappear.");
            Assert.That(eventDetails, Does.Contain("Family"), "Removal should update the owner without changing the appointment ID.");
            Assert.That(familyAgenda, Does.Contain("Library").And.Contain("Sample appointment"), "Removal should preserve appointments and linked events under Family.");
        }
    }

    [Test]
    public async Task FamilyNameAndMembershipAreProtected()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri shared = new("/api/v1/household/profiles/family", UriKind.Relative);

        // Act
        using HttpResponseMessage renamed = await client.PutAsJsonAsync(shared, new { name = "Everyone else" });
        using HttpResponseMessage removed = await client.DeleteAsync(shared);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(renamed.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "The built-in Family profile must keep its name.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "The built-in Family profile cannot be removed.");
        }
    }

    private static Uri AgendaFor(string owner) =>
        new("/api/v1/calendar/agenda?day=2028-02-29&owner=" + Uri.EscapeDataString(owner), UriKind.Relative);

    [Test]
    public async Task CloudCapabilitiesDoNotExposeTheHouseholdDirectory()
    {
        // Arrange
        await using IsolatedHost host = new("Cloud");
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage response = await client.GetAsync(Profiles);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "A stateless Cloud host must not expose household profiles.");
    }
}
