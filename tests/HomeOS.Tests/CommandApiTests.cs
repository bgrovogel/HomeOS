using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CommandApiTests
{
    private static readonly Uri Commands = new("/api/v1/assistant/commands", UriKind.Relative);
    private static readonly Uri Appointments = new("/api/v1/calendar/appointments", UriKind.Relative);
    private static readonly Uri Groceries = new("/api/v1/household/groceries", UriKind.Relative);
    private static readonly Uri Additions = new("/api/v1/household/groceries/additions", UriKind.Relative);
    private static readonly string[] SpokenItems = ["milk", "eggs"];
    private static readonly string[] AddedNames = ["milk", " Eggs ", ""];
    private static readonly string[] LateNames = ["Bread"];
    private static readonly string[] ControlNames = ["Bad\u0007name"];
    private const string MoveHelp = "Choose Edit beside a local event in Calendar. Imported events are read-only.";
    private const string SeriesHelp = "Choose Edit in Calendar to move a series or an appointment with an end time.";

    private static async Task<JsonElement> Ask(HttpClient client, string text)
    {
        using HttpResponseMessage response = await client.PostAsJsonAsync(Commands, new { text, today = "2028-02-29" });
        return response.StatusCode == HttpStatusCode.OK
            ? await response.Content.ReadFromJsonAsync<JsonElement>()
            : JsonSerializer.SerializeToElement(new { kind = "status " + (int)response.StatusCode });
    }

    private static object Draft(string name, string day = "2028-03-01", string repeat = "None", string? time = "16:00:00", string? end = null) =>
        new { name, person = "Alex", day, time, end, repeat, until = (string?)null, location = "Field 2", notes = "Synthetic" };

    private static async Task<HttpResponseMessage> Put(HttpClient client, string id, string tag, JsonElement draft)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, new Uri($"/api/v1/calendar/appointments/{id}", UriKind.Relative));
        request.Content = JsonContent.Create(draft);
        request.Headers.Add("If-Match", tag);
        return await client.SendAsync(request);
    }

    [Test]
    public async Task InterpretsTimersGroceriesAndDevicesWithoutChangingTheHousehold()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        JsonElement timer = await Ask(client, "Set a timer for 10 minutes called Tea");
        JsonElement groceries = await Ask(client, "Add milk and eggs to my grocery list");
        JsonElement device = await Ask(client, "turn on the kitchen lights");
        JsonElement unknown = await Ask(client, "what's the weather");
        string list = await client.GetStringAsync(Groceries);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(timer.GetProperty("kind").GetString(), Is.EqualTo("timer"), "A timer phrase should start a browser timer.");
            Assert.That(timer.GetProperty("seconds").GetInt32(), Is.EqualTo(600), "The timer length should be returned in seconds.");
            Assert.That(timer.GetProperty("name").GetString(), Is.EqualTo("Tea"), "A named timer should keep its name.");
            Assert.That(groceries.GetProperty("kind").GetString(), Is.EqualTo("groceries"), "A list phrase should describe a grocery addition.");
            Assert.That(groceries.GetProperty("items").EnumerateArray().Select(item => item.GetString()), Is.EqualTo(SpokenItems), "Each spoken item should be listed.");
            Assert.That(device.GetProperty("kind").GetString(), Is.EqualTo("message"), "Device commands must not become actions.");
            Assert.That(device.GetProperty("message").GetString(), Does.Contain("Nothing was sent to any device"), "The refusal should say no device was contacted.");
            Assert.That(unknown.GetProperty("message").GetString(), Does.StartWith("Try one of the examples"), "Unknown commands should point to the examples.");
            Assert.That(list, Is.EqualTo("[]"), "Interpreting a grocery command must not write the list.");
        }
    }

    [Test]
    public async Task ProposesANewAppointmentWithoutSavingIt()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        JsonElement reply = await Ask(client, "Schedule kite flying tomorrow at 5 PM");
        string agenda = await client.GetStringAsync(new Uri("/api/v1/calendar/agenda?day=2028-03-01", UriKind.Relative));

        // Assert
        JsonElement draft = reply.GetProperty("draft");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(reply.GetProperty("kind").GetString(), Is.EqualTo("review"), "A new appointment needs review before saving.");
            Assert.That(reply.GetProperty("action").GetString(), Is.EqualTo("create"), "The review should create a new appointment.");
            Assert.That(draft.GetProperty("name").GetString(), Is.EqualTo("kite flying"), "The spoken title should be proposed.");
            Assert.That(draft.GetProperty("person").GetString(), Is.EqualTo("Family"), "New spoken appointments belong to Family like the legacy dashboard.");
            Assert.That(draft.GetProperty("day").GetString(), Is.EqualTo("2028-03-01"), "Tomorrow should follow the screen's date.");
            Assert.That(draft.GetProperty("time").GetString(), Is.EqualTo("17:00:00"), "5 PM should use the 24-hour clock.");
            Assert.That(draft.GetProperty("repeat").GetString(), Is.EqualTo("None"), "A spoken appointment does not repeat.");
            Assert.That(agenda, Does.Not.Contain("kite flying"), "Nothing is saved until the family confirms the review.");
        }
    }

    [Test]
    public async Task ProposesAMoveThatSavesOnlyWithTheReviewedVersion()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage created = await client.PostAsJsonAsync(Appointments, Draft("Soccer practice"));
        string id = created.Headers.Location!.OriginalString.Split('/')[^1];
        string tag = created.Headers.ETag!.Tag;

        // Act
        JsonElement reply = await Ask(client, "Move soccer practice to Friday at 6 PM");
        JsonElement keepTime = await Ask(client, "reschedule Soccer Practice to Saturday");
        string unchanged = await client.GetStringAsync(created.Headers.Location);
        using HttpResponseMessage saved = await Put(client, id, reply.GetProperty("tag").GetString()!, reply.GetProperty("draft"));
        using HttpResponseMessage stale = await Put(client, id, reply.GetProperty("tag").GetString()!, keepTime.GetProperty("draft"));
        string moved = await client.GetStringAsync(created.Headers.Location);

        // Assert
        JsonElement draft = reply.GetProperty("draft");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(reply.GetProperty("action").GetString(), Is.EqualTo("move"), "Moving should be reviewed as an edit.");
            Assert.That(reply.GetProperty("id").GetString(), Is.EqualTo(id), "The single matching appointment should be proposed.");
            Assert.That(reply.GetProperty("tag").GetString(), Is.EqualTo(tag), "The review must carry the version the family saw.");
            Assert.That(draft.GetProperty("day").GetString(), Is.EqualTo("2028-03-03"), "Friday should follow the screen's date.");
            Assert.That(draft.GetProperty("time").GetString(), Is.EqualTo("18:00:00"), "The spoken time should replace the old time.");
            Assert.That(draft.GetProperty("location").GetString(), Is.EqualTo("Field 2"), "Moving should keep unrelated details.");
            Assert.That(draft.GetProperty("person").GetString(), Is.EqualTo("Alex"), "Moving should keep the owner.");
            Assert.That(keepTime.GetProperty("draft").GetProperty("time").GetString(), Is.EqualTo("16:00:00"), "A move without a time keeps the original time.");
            Assert.That(unchanged, Does.Contain("2028-03-01"), "Interpreting a move must not change the appointment.");
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Confirming the review should save the move.");
            Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionFailed), "An outdated review must not overwrite a newer appointment.");
            Assert.That(moved, Does.Contain("2028-03-03"), "The confirmed move should persist.");
        }
    }

    [Test]
    public async Task RefusesToMoveAmbiguousMissingRepeatingOrTimedAppointments()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        foreach (object draft in new[] { Draft("Swim"), Draft("swim", "2028-03-02"), Draft("Piano", repeat: "Weekly"), Draft("Tea", end: "17:00:00"), Draft("Kite") })
        {
            using HttpResponseMessage created = await client.PostAsJsonAsync(Appointments, draft);
            Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created), "Prerequisite synthetic appointments should be created.");
        }

        // Act
        JsonElement ambiguous = await Ask(client, "move swim to Friday");
        JsonElement missing = await Ask(client, "move recital to Friday");
        JsonElement series = await Ask(client, "move piano to Friday");
        JsonElement timed = await Ask(client, "move tea to Friday");
        JsonElement unclear = await Ask(client, "move kite to the park");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ambiguous.GetProperty("message").GetString(), Is.EqualTo(MoveHelp), "Two matching appointments need the editor.");
            Assert.That(missing.GetProperty("message").GetString(), Is.EqualTo(MoveHelp), "Only saved local appointments can be moved.");
            Assert.That(series.GetProperty("message").GetString(), Is.EqualTo(SeriesHelp), "A repeating series needs the editor.");
            Assert.That(timed.GetProperty("message").GetString(), Is.EqualTo(SeriesHelp), "An appointment with an end time needs the editor.");
            Assert.That(unclear.GetProperty("message").GetString(), Does.StartWith("Try one of the examples"), "A destination without a day should point to the examples.");
        }
    }

    [Test]
    public async Task RejectsInvalidCommandRequestsAndCloudHosting()
    {
        // Arrange
        await using IsolatedHost host = new();
        await using IsolatedHost cloud = new("Cloud");
        using HttpClient client = host.CreateClient();
        using HttpClient stateless = cloud.CreateClient();

        // Act
        using HttpResponseMessage missing = await client.PostAsJsonAsync(Commands, new { today = "2028-02-29" });
        using HttpResponseMessage blank = await client.PostAsJsonAsync(Commands, new { text = " ", today = "2028-02-29" });
        using HttpResponseMessage tooLong = await client.PostAsJsonAsync(Commands, new { text = new string('a', 501), today = "2028-02-29" });
        using HttpResponseMessage badDay = await client.PostAsJsonAsync(Commands, new { text = "set a timer for 1 minute", today = "2028-02-30" });
        using HttpResponseMessage noDay = await client.PostAsJsonAsync(Commands, new { text = "set a timer for 1 minute" });
        using HttpResponseMessage edgeDay = await client.PostAsJsonAsync(Commands, new { text = "set a timer for 1 minute", today = "9999-12-31" });
        using HttpResponseMessage longest = await client.PostAsJsonAsync(Commands, new { text = new string('a', 500), today = "2028-02-29" });
        using HttpResponseMessage hosted = await stateless.PostAsJsonAsync(Commands, new { text = "set a timer for 1 minute", today = "2028-02-29" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A command needs text.");
            Assert.That(blank.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Blank text is not a command.");
            Assert.That(tooLong.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Commands are limited to 500 characters.");
            Assert.That(longest.StatusCode, Is.EqualTo(HttpStatusCode.OK), "A 500 character command is allowed.");
            Assert.That(badDay.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The screen date must be a real date.");
            Assert.That(noDay.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The screen date is required.");
            Assert.That(edgeDay.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The screen date must leave room for tomorrow.");
            Assert.That(hosted.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Stateless Cloud hosting has no household commands.");
        }
    }

    [Test]
    public async Task AddsSpokenGroceriesOnlyAgainstTheCurrentListVersion()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Groceries);
        using var seed = new HttpRequestMessage(HttpMethod.Put, Groceries) { Content = JsonContent.Create(new[] { new { name = "Milk", done = true } }) };
        seed.Headers.Add("If-Match", initial.Headers.ETag!.Tag);
        using HttpResponseMessage seeded = await client.SendAsync(seed);
        string revision = seeded.Headers.ETag!.Tag;

        // Act
        using HttpResponseMessage added = await Add(client, revision, AddedNames);
        using HttpResponseMessage stale = await Add(client, revision, LateNames);
        using HttpResponseMessage unversioned = await Add(client, null, LateNames);
        using HttpResponseMessage invalid = await Add(client, added.Headers.ETag?.Tag, ControlNames);
        using HttpResponseMessage empty = await Add(client, added.Headers.ETag?.Tag, []);
        string list = await client.GetStringAsync(Groceries);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(added.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Spoken groceries should be added to the current list.");
            Assert.That(added.Headers.ETag?.Tag, Is.Not.Null.And.Not.EqualTo(revision), "Adding should advance the list version.");
            Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionFailed), "An outdated list version must not be changed.");
            Assert.That(unversioned.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionRequired), "Adding requires the version the screen saw.");
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Control characters are not grocery names.");
            Assert.That(empty.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "An addition needs at least one name.");
            Assert.That(list, Is.EqualTo("""[{"name":"Milk","done":false},{"name":"Eggs","done":false}]"""), "Existing items reopen and new items are appended once.");
        }
    }

    [Test]
    public async Task SimpleContentTypesCannotWriteOrReadThroughMigrationRoutes(
        [Values("/api/v1/household/groceries/additions", "/api/v1/assistant/commands")] string route,
        [Values("text/plain", "application/x-www-form-urlencoded")] string contentType)
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Groceries);
        string before = await initial.Content.ReadAsStringAsync();
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(route, UriKind.Relative))
        {
            Content = new StringContent("""{"names":["Milk"],"text":"move lesson to friday","today":"2028-02-29"}""", Encoding.UTF8, contentType),
        };
        request.Headers.TryAddWithoutValidation("If-Match", initial.Headers.ETag!.Tag);

        // Act
        using HttpResponseMessage response = await client.SendAsync(request);
        string after = await client.GetStringAsync(Groceries);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.UnsupportedMediaType), "A request a page can send without a preflight must be refused.");
            Assert.That(after, Is.EqualTo(before), "A refused request must not change the grocery list.");
        }
    }

    private static async Task<HttpResponseMessage> Add(HttpClient client, string? revision, string[] names)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Additions) { Content = JsonContent.Create(new { names }) };
        if (revision is not null) request.Headers.TryAddWithoutValidation("If-Match", revision);
        return await client.SendAsync(request);
    }
}
