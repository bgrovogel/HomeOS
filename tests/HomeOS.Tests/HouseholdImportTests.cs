using HomeOS.Api;
using Microsoft.Data.Sqlite;
using System.Text.Json;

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
        using var db = Open();
        var sections = new HouseholdSections(db, Household);

        // Act
        sections.Import(Sample);
        var original = sections.Read("items")!;
        var saved = sections.Replace("items", "[]", original.Revision);
        sections.Import(Sample);
        var after = sections.Read("items")!;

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
        using var db = Open();
        var first = new HouseholdSections(db, Household);
        var second = new HouseholdSections(db, Guid.NewGuid());
        first.Import(Sample);
        var revision = first.Read("items")!.Revision;

        // Act
        var cross = second.Replace("items", "[]", revision);
        var stale = first.Replace("items", "[]", revision - 1);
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
        using var db = Open();
        var store = new HouseholdSections(db, Household);
        var text = $$"""{"rev":3,"items":{{items}},"events":{{events}},"meals":{},"recipes":[]}""";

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
        using var db = Open();
        var store = new HouseholdSections(db, Household);
        using var command = db.CreateCommand();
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
        using var db = Open();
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
        var root = Directory.CreateTempSubdirectory("homeos-stage-");
        try
        {
            var source = Path.Combine(root.FullName, "synthetic.json");
            var target = Path.Combine(root.FullName, "new.db");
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
}
