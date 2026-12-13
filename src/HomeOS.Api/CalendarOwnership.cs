using Microsoft.Data.Sqlite;

namespace HomeOS.Api;

internal static class CalendarOwnership
{
    internal static void Transfer(SqliteConnection connection, SqliteTransaction transaction, Guid household, string previous, string next)
    {
        using SqliteCommand command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            UPDATE Rows
            SET Payload = json_set(Payload, '$.Draft.Person', $next),
                Tag = '"' || lower(hex(randomblob(16))) || '"'
            WHERE Household = $household AND json_extract(Payload, '$.Draft.Person') = $previous;
            UPDATE FeedLinks SET Owner = $next WHERE Household = $household AND Owner = $previous;
            """;
        command.Parameters.AddWithValue("$household", household);
        command.Parameters.AddWithValue("$previous", previous);
        command.Parameters.AddWithValue("$next", next);
        command.ExecuteNonQuery();
    }
}
