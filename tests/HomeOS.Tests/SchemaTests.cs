using Microsoft.EntityFrameworkCore;
using HomeOS.Api;
using Microsoft.Data.Sqlite;

namespace HomeOS.Tests;

[TestFixture]
public sealed class SchemaTests
{
    private DirectoryInfo root = null!;
    private string Database => Path.Combine(root.FullName, "test.db");
    private string Connection => new SqliteConnectionStringBuilder { DataSource = Database, Pooling = false }.ToString();

    [SetUp]
    public void CreateDirectory() => root = Directory.CreateTempSubdirectory("homeos-upgrade-");

    [TearDown]
    public void CleanUp() => root.Delete(true);

    private static object? Sql(SqliteConnection db, string sql)
    {
        using var command = db.CreateCommand();
        command.CommandText = sql;
        return command.ExecuteScalar();
    }

    [Test]
    public void UpgradePreservesRowsAndRecoveryDoesNotOverwriteCurrentDatabase()
    {
        // Arrange
        using var db = new SqliteConnection(Connection);
        db.Open();
        Sql(db, """
            CREATE TABLE Rows (Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL,
             Tag TEXT NOT NULL, PRIMARY KEY(Household,Id));
            INSERT INTO Rows VALUES ('sample','one','original','version');
            """);
        var recovered = Path.Combine(root.FullName, "recovered.db");

        // Act
        var backup = Schema.Upgrade(db);
        var repeated = Schema.Upgrade(db);
        var original = Sql(db, "SELECT Payload FROM Rows");
        Sql(db, "UPDATE Rows SET Payload='updated'");
        Schema.RestoreCopy(backup!, recovered);

        // Assert
        Assert.That(original, Is.EqualTo("original"));
        Assert.That(repeated, Is.Null);
        Assert.That(Sql(db, "PRAGMA user_version"), Is.EqualTo(1));
        Assert.That(Sql(db, "SELECT count(*) FROM FeedLinks"), Is.EqualTo(0));
        Assert.That(Sql(db, "SELECT Payload FROM Rows"), Is.EqualTo("updated"));
        using var copy = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = recovered, Pooling = false }.ToString());
        copy.Open();
        Assert.That(Sql(copy, "SELECT Payload FROM Rows"), Is.EqualTo("original"));
        Assert.That(Sql(copy, "PRAGMA user_version"), Is.EqualTo(0));
        Assert.That(() => Schema.RestoreCopy(backup!, Database), Throws.InstanceOf<IOException>());
    }

    [TestCase("PRAGMA user_version=999")]
    [TestCase("CREATE TABLE Other (value TEXT)")]
    [TestCase("CREATE TABLE Rows (id TEXT)")]
    public void UnknownSchemaIsLeftUnmodified(string setup)
    {
        // Arrange
        using var db = new SqliteConnection(Connection);
        db.Open();
        Sql(db, setup);
        var before = Sql(db, "PRAGMA schema_version");

        // Act
        void Upgrade() => Schema.Upgrade(db);

        // Assert
        Assert.That(Upgrade, Throws.TypeOf<InvalidDataException>());
        Assert.That(Sql(db, "PRAGMA schema_version"), Is.EqualTo(before));
        Assert.That(root.GetFiles(), Has.Length.EqualTo(1));
    }

    [Test]
    public void AdoptsTheOriginalEntityFrameworkSchema()
    {
        // Arrange
        var options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(Connection).Options;
        using var store = new CalendarDatabase(options, new HostingProfile("Local", Guid.NewGuid(), Connection));
        store.Database.EnsureCreated();
        using var db = new SqliteConnection(Connection);
        db.Open();

        // Act
        var backup = Schema.Upgrade(db);

        // Assert
        Assert.That(File.Exists(backup), Is.True);
        Assert.That(Sql(db, "PRAGMA user_version"), Is.EqualTo(1));
    }

    [Test]
    public void UnexpectedExtraColumnIsNotSilentlyAdopted()
    {
        // Arrange
        using var db = new SqliteConnection(Connection);
        db.Open();
        Sql(db, "CREATE TABLE Rows (Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL, Tag TEXT NOT NULL, Extra INTEGER, PRIMARY KEY(Household,Id))");

        // Act
        void Upgrade() => Schema.Upgrade(db);

        // Assert
        Assert.That(Upgrade, Throws.TypeOf<InvalidDataException>());
    }
}
