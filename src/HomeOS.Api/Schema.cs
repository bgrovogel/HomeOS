using Microsoft.Data.Sqlite;

namespace HomeOS.Api;

internal static class Schema
{
    private const long Current = 2;

    private static object? Sql(SqliteConnection db, string sql, SqliteTransaction? transaction = null)
    {
        using SqliteCommand command = db.CreateCommand();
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
        string? tables = Sql(db, """
            SELECT group_concat(name, ',') FROM
            (SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name)
            """) as string;
        if (tables is null && version == 0) return;
        if (version == 2 ? tables != "FeedLinks,Rows,Sections" : tables != "FeedLinks,Rows" && !(tables == "Rows" && version == 0))
            throw new InvalidDataException("Unrecognized HomeOS database.");
        object? columns = Sql(db, """
            SELECT group_concat(CASE WHEN type='TEXT' AND "notnull"=1 THEN name || pk ELSE 'INVALID' END, ',') FROM pragma_table_info('Rows')
            """);
        if (columns is not "Household1,Id2,Payload0,Tag0")
            throw new InvalidDataException("Unexpected appointment schema.");
        if (tables != "Rows" && Sql(db, """
            SELECT group_concat(CASE WHEN type='TEXT' AND "notnull"=1 THEN name || pk ELSE 'INVALID' END, ',') FROM pragma_table_info('FeedLinks')
            """) is not "Household1,Id2,Provider0,Owner0,ProtectedUrl0")
            throw new InvalidDataException("Unexpected subscription schema.");
        if (version == 2 && Sql(db, """
            SELECT group_concat(name || ':' || type || pk || "notnull", ',') FROM pragma_table_info('Sections')
            """) is not "Household:TEXT11,Name:TEXT21,Payload:TEXT01,Revision:INTEGER01,Contract:INTEGER01")
            throw new InvalidDataException("Unexpected section schema.");
    }

    internal static string? Upgrade(SqliteConnection db)
    {
        long version = (long)Sql(db, "PRAGMA user_version")!;
        if (version is < 0 or > Current) throw new InvalidDataException("Unsupported HomeOS schema version.");
        ValidateTables(db, version);
        if (version == Current) return null;

        string? backup = null;
        if (Sql(db, "SELECT count(*) FROM sqlite_schema WHERE name='Rows'") is 1L)
        {
            backup = $"{db.DataSource}.pre-v2-{Guid.NewGuid():N}.db";
            Copy(db, backup);
        }

        using SqliteTransaction transaction = db.BeginTransaction();
        Sql(db, """
            CREATE TABLE IF NOT EXISTS Rows (
                Household TEXT NOT NULL, Id TEXT NOT NULL, Payload TEXT NOT NULL,
                Tag TEXT NOT NULL, PRIMARY KEY (Household, Id));
            CREATE TABLE IF NOT EXISTS FeedLinks (
                Household TEXT NOT NULL, Id TEXT NOT NULL, Provider TEXT NOT NULL,
                Owner TEXT NOT NULL, ProtectedUrl TEXT NOT NULL, PRIMARY KEY (Household, Id));
            CREATE TABLE Sections (
                Household TEXT NOT NULL, Name TEXT NOT NULL, Payload TEXT NOT NULL,
                Revision INTEGER NOT NULL, Contract INTEGER NOT NULL, PRIMARY KEY (Household, Name));
            PRAGMA user_version = 2;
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

    internal static void Copy(SqliteConnection db, string target)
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
