using Microsoft.EntityFrameworkCore;
using System.Net.Http.Json;
using HomeOS.Api;
using Microsoft.Data.Sqlite;
using System.Text.Json;
using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class HouseholdImportTests
{
    private static readonly Guid Household = Guid.NewGuid();
    private const string Sample = """
        {"rev":11,"people":["Chris"],"profiles":[{"name":"Chris","key":"abc"}],
        "items":[{"name":"Milk","done":false}],"recipes":[{"name":"Soup","ingredients":"2 carrots","method":"Cook"}],
        "meals":{"2028-02-29":"Soup"},"portions":{"2028-02-29":3},"ledger":[],"chores":[],"rewards":[],
        "events":[{"name":"School","day":"2028-02-28","time":"08:15","person":"Chris","repeat":"daily","skip":["2028-02-29"]}]}
        """;

    private static SqliteConnection Open()
    {
        var connection = new SqliteConnection("Data Source=:memory:");
        connection.Open();
        Schema.Upgrade(connection);
        return connection;
    }

    [TestCase("[{\"name\":\"Chris\",\"color\":\"#336699\"}]")]
    [TestCase("{\"Chris\":\"#336699\"}")]
    public void StagesProfileColorsWithTheLegacyProfileRecords(string colors)
    {
        // Arrange
        using SqliteConnection connection = Open();
        var sections = new HouseholdSections(connection, Household);
        string snapshot = Sample.TrimEnd()[..^1] + ",\"profileColors\":" + colors + "}";

        // Act
        sections.Import(snapshot);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(sections.Read("profileColors")?.Payload, Is.EqualTo(colors), "Staging should preserve the profile color overrides.");
            Assert.That(sections.Read("profiles")?.Payload, Does.Contain("\"key\":\"abc\""), "Staging should preserve the existing profile identifier.");
        }
    }

    [TestCase("[{\"name\":\"Chris\",\"color\":\"#336699\"}]")]
    [TestCase("{\"Chris\":\"#336699\"}")]
    public void RenamingAndRemovingAProfilePreserveStagedOwnership(string colors)
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-profile-transfer-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        string snapshot = Sample.Replace("\"ledger\":[],\"chores\":[]",
            "\"ledger\":[{\"person\":\"Chris\",\"points\":2}],\"chores\":[{\"person\":\"Chris\",\"title\":\"Dishes\"}]", StringComparison.Ordinal);
        snapshot = snapshot.TrimEnd()[..^1] + ",\"profileColors\":" + colors + ",\"feedOwners\":{\"work\":\"Chris\"}}";
        File.WriteAllText(source, snapshot);

        try
        {
            HouseholdSections.Stage(source, database, Household);
            var catalog = new ProfileCatalog(new HostingProfile("Local", Household, $"Data Source={database};Pooling=False"));
            using var connection = new SqliteConnection($"Data Source={database};Pooling=False");
            connection.Open();
            var sections = new HouseholdSections(connection, Household);

            // Act
            ProfileChange renamed = catalog.ChangeName("abc", "Sky");
            string? renamedColor = sections.Read("profileColors")?.Payload;
            string? renamedChore = sections.Read("chores")?.Payload;
            ProfileChange removed = catalog.ChangeName("abc", null);
            string? remainingChores = sections.Read("chores")?.Payload;
            string? remainingLedger = sections.Read("ledger")?.Payload;
            string? remainingFeeds = sections.Read("feedOwners")?.Payload;
            string? remainingColors = sections.Read("profileColors")?.Payload;

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(renamed, Is.EqualTo(ProfileChange.Saved), "The profile should remain addressable by its original staged key.");
                Assert.That(renamedColor, Does.Contain("Sky").And.Contain("#336699"), "Renaming should preserve the existing color under the new name.");
                Assert.That(renamedChore, Does.Contain("Sky").And.Contain("Dishes"), "Renaming should preserve the staged chore.");
                Assert.That(removed, Is.EqualTo(ProfileChange.Saved), "The same key should be removable after a rename.");
                Assert.That(remainingChores, Does.Contain("Family").And.Contain("Dishes"), "Profile removal must transfer chores without deleting them.");
                Assert.That(remainingLedger, Does.Contain("Family").And.Contain("points"), "Profile removal must retain reward history.");
                Assert.That(remainingFeeds, Does.Contain("Family").And.Contain("work"), "Profile removal must preserve staged feed ownership.");
                Assert.That(remainingColors, Does.Not.Contain("Sky"), "Removing a profile must clear its personal color.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public void ImportPreservesSourceAndRepeatedRunsLeaveNewerChangesAlone()
    {
        // Arrange
        using SqliteConnection connection = Open();
        var sections = new HouseholdSections(connection, Household);

        // Act
        sections.Import(Sample);
        Section original = sections.Read("items")!;
        bool saved = sections.Replace("items", "[]", original.Revision);
        sections.Import(Sample);
        Section after = sections.Read("items")!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(original.Payload, Does.Contain("Milk"), "Staging should preserve the original grocery item.");
            Assert.That(saved, Is.True, "A write with the current revision should succeed.");
            Assert.That(after.Payload, Is.EqualTo("[]"), "The grocery section should contain the replacement payload.");
            Assert.That(after.Revision, Is.EqualTo(original.Revision + 1),
                "Replacing a section should increment its revision once.");
            Assert.That(sections.Read("profiles")!.Payload, Does.Contain("Chris"),
                "Staging should preserve the original profile.");
            Assert.That(sections.Read("meals")!.Payload, Does.Contain("Soup"),
                "Staging should preserve the meal plan entry.");
            Assert.That(sections.Read("events")!.Payload, Does.Contain("2028-02-29"),
                "Staging should preserve the calendar event date.");
        }
    }

    [Test]
    public void RejectsConflictingWritesAndDoesNotLeakBetweenHouseholds()
    {
        // Arrange
        using SqliteConnection connection = Open();
        var first = new HouseholdSections(connection, Household);
        var second = new HouseholdSections(connection, Guid.NewGuid());
        first.Import(Sample);
        long revision = first.Read("items")!.Revision;

        // Act
        bool cross = second.Replace("items", "[]", revision);
        bool stale = first.Replace("items", "[]", revision - 1);
        void Overwrite() => first.Import(Sample.Replace("Milk", "Butter", StringComparison.Ordinal));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(cross || stale, Is.False, "Both stale and cross-household writes should be rejected.");
            Assert.That(second.Read("items"), Is.Null, "A different household should not see the staged grocery section.");
            Assert.That(Overwrite, Throws.TypeOf<InvalidOperationException>(),
                "Importing a different source over a staged snapshot should be rejected.");
            Assert.That(first.Read("items")!.Payload, Does.Contain("Milk"),
                "Rejected writes should leave the original groceries intact.");
        }
    }

    [TestCase("{}", "[]")]
    [TestCase("[]", "null")]
    public void InvalidDataCannotLeavePartialRecords(string items, string events)
    {
        // Arrange
        using SqliteConnection connection = Open();
        var store = new HouseholdSections(connection, Household);
        string text = $$"""{"rev":3,"items":{{items}},"events":{{events}},"meals":{},"recipes":[]}""";

        // Act
        void Import() => store.Import(text);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Import, Throws.TypeOf<InvalidDataException>(),
                "A malformed household snapshot should be rejected.");
            Assert.That(store.Read("rev"), Is.Null, "A rejected snapshot should leave the revision section unwritten.");
        }
    }

    [Test]
    public void TransactionRollsBackIfALaterSectionFails()
    {
        // Arrange
        using SqliteConnection connection = Open();
        var store = new HouseholdSections(connection, Household);
        using SqliteCommand command = connection.CreateCommand();
        command.CommandText = "CREATE TRIGGER reject_recipe BEFORE INSERT ON Sections WHEN NEW.Name='recipes' BEGIN SELECT RAISE(ABORT,'fixture'); END";
        command.ExecuteNonQuery();

        // Act
        void Import() => store.Import(Sample);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Import, Throws.TypeOf<SqliteException>(),
                "The simulated SQLite failure should surface to the importer.");
            Assert.That(store.Read("items"), Is.Null,
                "A failure partway through staging should roll back the earlier grocery insert.");
        }
    }

    [TestCase("[]")]
    [TestCase("{}")]
    [TestCase("{\"rev\":-1}")]
    [TestCase("{\"rev\":\"1\"}")]
    [TestCase("{\"rev\":1.5}")]
    [TestCase("{\"rev\":1,\"rev\":2}")]
    [TestCase("{\"rev\":1,\"tokens\":{}}")]
    [TestCase("{\"rev\":1,\"items\":[]}")]
    [TestCase("{\"rev\":1,\"items\":[],\"recipes\":[]}")]
    [TestCase("{\"rev\":1,\"items\":[],\"recipes\":[],\"meals\":{}}")]
    public void IncompleteOrUnrecognizedInputIsRejected(string input)
    {
        // Arrange
        using SqliteConnection connection = Open();
        var sections = new HouseholdSections(connection, Household);

        // Act
        void Import() => sections.Import(input);

        // Assert
        Assert.That(Import, Throws.TypeOf<InvalidDataException>(),
            "The invalid source section should prevent the import.");
    }

    [Test]
    public void OfflineImportRefusesExistingDestination()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-stage-");
        try
        {
            string source = Path.Combine(root.FullName, "synthetic.json");
            string target = Path.Combine(root.FullName, "new.db");
            File.WriteAllText(source, Sample);

            // Act
            HouseholdSections.Stage(source, target, Household);
            void Again() => HouseholdSections.Stage(source, target, Household);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(Again, Throws.InstanceOf<IOException>(),
                    "A second staging run should refuse to replace the existing output file.");
                Assert.That(File.ReadAllText(source), Is.EqualTo(Sample),
                    "Staging should leave the source document byte-for-byte unchanged.");
            }
            using var connection = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = target, Pooling = false }.ToString());
            connection.Open();
            Assert.That(new HouseholdSections(connection, Household).Read("recipes")!.Payload, Does.Contain("Soup"),
                "The staged database should contain the original recipe.");
        }
        finally { root.Delete(true); }
    }

    [Test]
    public async Task StagedCalendarExposesTypedEventsAndRealOwnerNames()
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-typed-");
        try
        {
            string source = Path.Combine(root.FullName, "synthetic.json");
            string target = Path.Combine(root.FullName, "new.db");
            await File.WriteAllTextAsync(source, Sample);
            HouseholdSections.Stage(source, target, Household);
            await using var app = new IsolatedHost("Local", target, Household.ToString());
            using HttpClient client = app.CreateClient();

            // Act
            using JsonDocument? result = await client.GetFromJsonAsync<JsonDocument>(
                new Uri("/api/v1/calendar/agenda?owner=Chris&day=2028-02-28&days=3", UriKind.Relative));
            using JsonDocument? settings = await client.GetFromJsonAsync<JsonDocument>(
                new Uri("/api/v1/capabilities", UriKind.Relative));

            // Assert
            JsonElement[] entries = result!.RootElement.EnumerateArray().ToArray();
            // Prerequisite before indexing the expected pair.
            Assert.That(entries, Has.Length.EqualTo(2),
                "The converted recurring event should produce two visible occurrences.");

            using (Assert.EnterMultipleScope())
            {
                Assert.That(entries[0].GetProperty("time").GetString(), Is.EqualTo("08:15:00"),
                    "The converted event should preserve its local start time.");
                Assert.That(entries[1].GetProperty("occurrence").GetString(), Is.EqualTo("2028-03-01"),
                    "The series should skip the excluded date.");
                Assert.That(entries[0].GetProperty("id").GetString(), Is.EqualTo(entries[1].GetProperty("id").GetString()),
                    "Both converted occurrences should keep the same series ID.");
                Assert.That(settings!.RootElement.GetProperty("owners")[0].GetString(), Is.EqualTo("Chris"),
                    "The preview should expose the staged household calendar owner.");
            }
        }
        finally { root.Delete(true); }
    }

    [TestCase("2028-02-28", "not-a-date")]
    [TestCase("08:15", "27:00")]
    [TestCase("daily", "unsupported")]
    [TestCase("2028-02-29", "bad-day")]
    public void InvalidEventsPreventPublishingStagedDatabase(string before, string after)
    {
        // Arrange
        DirectoryInfo root = Directory.CreateTempSubdirectory("homeos-rejected-");
        try
        {
            string source = Path.Combine(root.FullName, "synthetic.json");
            string target = Path.Combine(root.FullName, "new.db");
            File.WriteAllText(source, Sample.Replace(before, after, StringComparison.Ordinal));

            // Act
            void Stage() => HouseholdSections.Stage(source, target, Household);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(Stage, Throws.TypeOf<InvalidDataException>(),
                    "A malformed event should fail typed conversion.");
                Assert.That(File.Exists(target), Is.False, "Failed typed conversion should leave no published database.");
            }
        }
        finally { root.Delete(true); }
    }

    [TestCase("[]", "{}")]
    [TestCase("[null]", "{}")]
    [TestCase("[]", "{\"name\":\"School\",\"person\":\"Missing\",\"day\":\"2028-02-29\"}")]
    [TestCase("[\"Case\",\"case\"]", "{}")]
    [TestCase("[\"Family\"]", "{}")]
    public void InvalidOwnersAndNamesCannotEnterTypedStore(string people, string entry)
    {
        // Arrange
        using SqliteConnection connection = Open();
        var sections = new HouseholdSections(connection, Household);
        sections.Import($$"""{"rev":0,"items":[],"meals":{},"recipes":[],"people":{{people}},"events":[{{entry}}]}""");
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(connection).Options;
        using var calendar = new CalendarDatabase(options, new HostingProfile("Local", Household, connection.ConnectionString));

        // Act
        void Convert() => LegacyCalendar.ConvertEvents(calendar, sections.Read("events")!.Payload);

        // Assert
        Assert.That(Convert, Throws.TypeOf<InvalidDataException>(),
            "Invalid owner assignments and names should fail conversion.");
    }

    [Test]
    public void MinimalAllDayEventDefaultsToFamily()
    {
        // Arrange
        using SqliteConnection connection = Open();
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(connection).Options;
        using var calendar = new CalendarDatabase(options, new HostingProfile("Local", Household, connection.ConnectionString));

        // Act
        LegacyCalendar.ConvertEvents(calendar, """[{"name":"Trip","day":"2028-02-29","time":""}]""");

        // Assert
        Appointment item = calendar.Snapshot().Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(item.Person, Is.EqualTo("Family"),
                "An unspecified owner should map to the shared Family calendar.");
            Assert.That(item.Time, Is.Null, "An unspecified time should remain an all-day event.");
        }
    }
}
