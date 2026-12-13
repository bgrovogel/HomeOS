using Microsoft.Data.Sqlite;

namespace HomeOS.Api;

internal static class Schema
{
    private const long Current = 1;

    private static object? Sql(SqliteConnection db, string sql, SqliteTransaction? transaction = null)
    {
        using var command = db.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        return command.ExecuteScalar();
    }

    private static void Verify(SqliteConnection db)
    {
        if (Sql(db, "PRAGMA quick_check") is not "ok")
            throw new InvalidDataException("SQLite integrity check failed.");
    }

    private static void ValidateTables(SqliteConnection db, long version)
    {
        var tables = Sql(db, """
            SELECT group_concat(name, ',') FROM
            (SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name)
            """) as string;
        if (tables is null && version == 0) return;
        if (tables != "FeedLinks,Rows" && !(tables == "Rows" && version == 0))
            throw new InvalidDataException("Unrecognized HomeOS database.");
        var columns = Sql(db, """
            SELECT group_concat(CASE WHEN type='TEXT' AND "notnull"=1 THEN name || pk ELSE 'INVALID' END, ',') FROM pragma_table_info('Rows')
            """);
        if (columns is not "Household1,Id2,Payload0,Tag0")
            throw new InvalidDataException("Unexpected appointment schema.");
        if (tables == "FeedLinks,Rows" && Sql(db, """
            SELECT group_concat(CASE WHEN type='TEXT' AND "notnull"=1 THEN name || pk ELSE 'INVALID' END, ',') FROM pragma_table_info('FeedLinks')
            """) is not "Household1,Id2,Provider0,Owner0,ProtectedUrl0")
            throw new InvalidDataException("Unexpected subscription schema.");
    }

    internal static string? Upgrade(SqliteConnection db)
    {
        var version = (long)Sql(db, "PRAGMA user_version")!;
        if (version is < 0 or > Current) throw new InvalidDataException("Unsupported HomeOS schema version.");
        ValidateTables(db, version);
        if (version == Current) return null;

        string? backup = null;
        if (Sql(db, "SELECT count(*) FROM sqlite_schema WHERE name='Rows'") is 1L)
        {
            backup = $"{db.DataSource}.pre-v1-{Guid.NewGuid():N}.db";
            Copy(db, backup);
        }

        using var transaction = db.BeginTransaction();
        Sql(db, """
            CREATE TABLE IF NOT EXISTS Rows (
                Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL,
                Tag TEXT NOT NULL, PRIMARY KEY (Household, Id));
            CREATE TABLE IF NOT EXISTS FeedLinks (
                Household TEXT NOT NULL, Id TEXT NOT NULL, Provider TEXT NOT NULL,
                Owner TEXT NOT NULL, ProtectedUrl TEXT NOT NULL, PRIMARY KEY (Household, Id));
            PRAGMA user_version = 1;
            """, transaction);
        transaction.Commit();
        return backup;
    }

    internal static void RestoreCopy(string source, string target)
    {
        using var db = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = source,
            Mode = SqliteOpenMode.ReadOnly,
            Pooling = false
        }.ToString());
        db.Open();
        Verify(db);
        Copy(db, target);
    }

    private static void Copy(SqliteConnection db, string target)
    {
        // Reserve a fresh destination. Never write over an existing installation.
        using (File.Open(target, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { }
        using var destination = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = target,
            Mode = SqliteOpenMode.ReadWrite,
            Pooling = false
        }.ToString());
        destination.Open();
        db.BackupDatabase(destination);
        Verify(destination);
    }
}
