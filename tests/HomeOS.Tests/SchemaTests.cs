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

    private static object? Sql(SqliteConnection connection, string sql)
    {
        using SqliteCommand command = connection.CreateCommand();
        command.CommandText = sql;
        return command.ExecuteScalar();
    }

    [Test]
    public void UpgradePreservesRowsAndRecoveryDoesNotOverwriteCurrentDatabase()
    {
        // Arrange
        using var connection = new SqliteConnection(Connection);
        connection.Open();
        Sql(connection, """
            CREATE TABLE Rows (Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL,
             Tag TEXT NOT NULL, PRIMARY KEY(Household,Id));
            INSERT INTO Rows VALUES ('sample','one','original','version');
            """);
        string recovered = Path.Combine(root.FullName, "recovered.db");

        // Act
        string? backup = Schema.Upgrade(connection);
        string? repeated = Schema.Upgrade(connection);
        object? original = Sql(connection, "SELECT Payload FROM Rows");
        Sql(connection, "UPDATE Rows SET Payload='updated'");
        Schema.RestoreCopy(backup!, recovered);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(original, Is.EqualTo("original"),
                "An upgrade backup should keep the database state before later updates.");
            Assert.That(repeated, Is.Null, "Reopening an upgraded database should not produce another backup.");
            Assert.That(Sql(connection, "PRAGMA user_version"), Is.EqualTo(2), "The database should finish at schema version two.");
            Assert.That(Sql(connection, "SELECT count(*) FROM FeedLinks"), Is.EqualTo(0),
                "Upgrading an existing database should initialize an empty subscriptions table.");
            Assert.That(Sql(connection, "SELECT Payload FROM Rows"), Is.EqualTo("updated"),
                "The active database should still contain the subsequent update.");
        }
        using var copy = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = recovered, Pooling = false }.ToString());
        copy.Open();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Sql(copy, "SELECT Payload FROM Rows"), Is.EqualTo("original"),
                "A restored copy should contain the pre-upgrade appointment value.");
            Assert.That(Sql(copy, "PRAGMA user_version"), Is.EqualTo(0),
                "A restored copy should preserve the source schema version.");
            Assert.That(() => Schema.RestoreCopy(backup!, Database), Throws.InstanceOf<IOException>(),
                "Restore should refuse to overwrite an existing database file.");
        }
    }

    [TestCase("PRAGMA user_version=999")]
    [TestCase("CREATE TABLE Other (value TEXT)")]
    [TestCase("CREATE TABLE Rows (id TEXT)")]
    public void UnknownSchemaIsLeftUnmodified(string setup)
    {
        // Arrange
        using var connection = new SqliteConnection(Connection);
        connection.Open();
        Sql(connection, setup);
        object? before = Sql(connection, "PRAGMA schema_version");

        // Act
        void Upgrade() => Schema.Upgrade(connection);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Upgrade, Throws.TypeOf<InvalidDataException>(),
                "Unexpected tables or columns should prevent automatic upgrade.");
            Assert.That(Sql(connection, "PRAGMA schema_version"), Is.EqualTo(before),
                "The failed upgrade should leave schema metadata unchanged.");
            Assert.That(root.GetFiles(), Has.Length.EqualTo(1),
                "The failed upgrade should not leave a backup or an extra data file.");
        }
    }

    [Test]
    public void AdoptsTheOriginalEntityFrameworkSchema()
    {
        // Arrange
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(Connection).Options;
        using var store = new CalendarDatabase(options, new HostingProfile("Local", Guid.NewGuid(), Connection));
        store.Database.EnsureCreated();
        using var connection = new SqliteConnection(Connection);
        connection.Open();

        // Act
        string? backup = Schema.Upgrade(connection);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(File.Exists(backup), Is.True, "A recognized older database should be backed up before upgrade.");
            Assert.That(Sql(connection, "PRAGMA user_version"), Is.EqualTo(2),
                "A recognized older database should upgrade to version two.");
        }
    }

    [Test]
    public void UnexpectedExtraColumnIsNotSilentlyAdopted()
    {
        // Arrange
        using var connection = new SqliteConnection(Connection);
        connection.Open();
        Sql(connection, "CREATE TABLE Rows (Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL, Tag TEXT NOT NULL, Extra INTEGER, PRIMARY KEY(Household,Id))");

        // Act
        void Upgrade() => Schema.Upgrade(connection);

        // Assert
        Assert.That(Upgrade, Throws.TypeOf<InvalidDataException>(),
            "A database created by a later HomeOS version should fail closed.");
    }
}
