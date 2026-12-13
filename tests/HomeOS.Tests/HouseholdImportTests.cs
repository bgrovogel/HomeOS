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
        var db = new SqliteConnection("Data Source=:memory:");
        db.Open();
        Schema.Upgrade(db);
        return db;
    }

    [Test]
    public void ImportPreservesSourceAndRepeatedRunsLeaveNewerChangesAlone()
    {
        // Arrange
        using SqliteConnection db = Open();
        var sections = new HouseholdSections(db, Household);

        // Act
        sections.Import(Sample);
        Section original = sections.Read("items")!;
        bool saved = sections.Replace("items", "[]", original.Revision);
        sections.Import(Sample);
        Section after = sections.Read("items")!;

        // Assert
        Assert.That(original.Payload, Does.Contain("Milk"));
        Assert.That(saved, Is.True);
        Assert.That(after.Payload, Is.EqualTo("[]"));
        Assert.That(after.Revision, Is.EqualTo(original.Revision + 1));
        Assert.That(sections.Read("profiles")!.Payload, Does.Contain("Chris"));
        Assert.That(sections.Read("meals")!.Payload, Does.Contain("Soup"));
        Assert.That(sections.Read("events")!.Payload, Does.Contain("2028-02-29"));
    }

    [Test]
    public void RejectsConflictingWritesAndDoesNotLeakBetweenHouseholds()
    {
        // Arrange
        using SqliteConnection db = Open();
        var first = new HouseholdSections(db, Household);
        var second = new HouseholdSections(db, Guid.NewGuid());
        first.Import(Sample);
        long revision = first.Read("items")!.Revision;

        // Act
        bool cross = second.Replace("items", "[]", revision);
        bool stale = first.Replace("items", "[]", revision - 1);
        void Overwrite() => first.Import(Sample.Replace("Milk", "Butter", StringComparison.Ordinal));

        // Assert
        Assert.That(cross || stale, Is.False);
        Assert.That(second.Read("items"), Is.Null);
        Assert.That(Overwrite, Throws.TypeOf<InvalidOperationException>());
        Assert.That(first.Read("items")!.Payload, Does.Contain("Milk"));
    }

    [TestCase("{}", "[]")]
    [TestCase("[]", "null")]
    public void InvalidDataCannotLeavePartialRecords(string items, string events)
    {
        // Arrange
        using SqliteConnection db = Open();
        var store = new HouseholdSections(db, Household);
        string text = $$"""{"rev":3,"items":{{items}},"events":{{events}},"meals":{},"recipes":[]}""";

        // Act
        void Import() => store.Import(text);

        // Assert
        Assert.That(Import, Throws.TypeOf<InvalidDataException>());
        Assert.That(store.Read("rev"), Is.Null);
    }

    [Test]
    public void TransactionRollsBackIfALaterSectionFails()
    {
        // Arrange
        using SqliteConnection db = Open();
        var store = new HouseholdSections(db, Household);
        using SqliteCommand command = db.CreateCommand();
        command.CommandText = "CREATE TRIGGER reject_recipe BEFORE INSERT ON Sections WHEN NEW.Name='recipes' BEGIN SELECT RAISE(ABORT,'fixture'); END";
        command.ExecuteNonQuery();

        // Act
        void Import() => store.Import(Sample);

        // Assert
        Assert.That(Import, Throws.TypeOf<SqliteException>());
        Assert.That(store.Read("items"), Is.Null);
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
        using SqliteConnection db = Open();
        var sections = new HouseholdSections(db, Household);

        // Act
        void Import() => sections.Import(input);

        // Assert
        Assert.That(Import, Throws.TypeOf<InvalidDataException>());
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
            Assert.That(Again, Throws.InstanceOf<IOException>());
            Assert.That(File.ReadAllText(source), Is.EqualTo(Sample));
            using var db = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = target, Pooling = false }.ToString());
            db.Open();
            Assert.That(new HouseholdSections(db, Household).Read("recipes")!.Payload, Does.Contain("Soup"));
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
            Assert.That(entries, Has.Length.EqualTo(2));
            Assert.That(entries[0].GetProperty("time").GetString(), Is.EqualTo("08:15:00"));
            Assert.That(entries[1].GetProperty("occurrence").GetString(), Is.EqualTo("2028-03-01"));
            Assert.That(entries[0].GetProperty("id").GetString(), Is.EqualTo(entries[1].GetProperty("id").GetString()));
            Assert.That(settings!.RootElement.GetProperty("owners")[0].GetString(), Is.EqualTo("Chris"));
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
            Assert.That(Stage, Throws.TypeOf<InvalidDataException>());
            Assert.That(File.Exists(target), Is.False);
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
        using SqliteConnection db = Open();
        var sections = new HouseholdSections(db, Household);
        sections.Import($$"""{"rev":0,"items":[],"meals":{},"recipes":[],"people":{{people}},"events":[{{entry}}]}""");
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(db).Options;
        using var calendar = new CalendarDatabase(options, new HostingProfile("Local", Household, db.ConnectionString));

        // Act
        void Convert() => LegacyCalendar.ConvertEvents(calendar, sections.Read("events")!.Payload);

        // Assert
        Assert.That(Convert, Throws.TypeOf<InvalidDataException>());
    }

    [Test]
    public void MinimalAllDayEventDefaultsToFamily()
    {
        // Arrange
        using SqliteConnection db = Open();
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(db).Options;
        using var calendar = new CalendarDatabase(options, new HostingProfile("Local", Household, db.ConnectionString));

        // Act
        LegacyCalendar.ConvertEvents(calendar, """[{"name":"Trip","day":"2028-02-29","time":""}]""");

        // Assert
        Appointment item = calendar.Snapshot().Single();
        Assert.That(item.Person, Is.EqualTo("Family"));
        Assert.That(item.Time, Is.Null);
    }
}
