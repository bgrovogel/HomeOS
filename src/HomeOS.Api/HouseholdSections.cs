using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

internal sealed record Section(string Payload, long Revision);

// Staging boundary for the original Node household document. No HTTP access.
internal sealed class HouseholdSections(SqliteConnection db, Guid household)
{
    private const string Fingerprint = "$source";

    private static bool Valid(string name, JsonElement value) => name switch
    {
        "rev" => value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out long rev) && rev >= 0,
        "meals" or "portions" or "profileColors" or "feedOwners" => value.ValueKind == JsonValueKind.Object,
        "items" or "recipes" or "events" or "people" or "profiles" or "chores" or "ledger" or "rewards"
            => value.ValueKind == JsonValueKind.Array,
        _ => false
    };

    internal static void Stage(string source, string target, Guid household)
    {
        using var staging = new SqliteConnection("Data Source=:memory:");
        staging.Open();
        Schema.Upgrade(staging);
        var sections = new HouseholdSections(staging, household);
        sections.Import(File.ReadAllText(source));
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(staging).Options;
        using var db = new CalendarDatabase(options, new HostingProfile("Local", household, staging.ConnectionString));
        LegacyCalendar.ConvertEvents(db, sections.Read("events")!.Payload);
        Schema.Copy(staging, target);
    }

    public void Import(string text)
    {
        if (household == Guid.Empty) throw new InvalidDataException("Household ID is required.");
        using var document = JsonDocument.Parse(text);
        JsonElement root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object) throw new InvalidDataException("Expected a household document.");
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (JsonProperty entry in root.EnumerateObject())
        {
            if (!Valid(entry.Name, entry.Value) || !fields.TryAdd(entry.Name, entry.Value.GetRawText()))
                throw new InvalidDataException("Unsupported, duplicate or malformed household section.");
        }
        if (!fields.ContainsKey("rev") || !fields.ContainsKey("items") || !fields.ContainsKey("recipes")
            || !fields.ContainsKey("meals") || !fields.ContainsKey("events"))
            throw new InvalidDataException("Missing required household section.");

        string digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
        using SqliteTransaction transaction = db.BeginTransaction();
        Section? existing = Read(Fingerprint, transaction);
        if (existing is not null)
        {
            if (existing.Payload != digest)
                throw new InvalidOperationException("A different household snapshot has already been staged.");
            return;
        }

        fields.Add(Fingerprint, digest);
        foreach ((string? name, string? payload) in fields)
        {
            using SqliteCommand command = Statement(name, transaction);
            command.CommandText = """
                INSERT INTO Sections (Household, Name, Payload, Revision, Contract)
                VALUES ($household, $name, $payload, 1, 1)
                """;
            command.Parameters.AddWithValue("$payload", payload);
            command.ExecuteNonQuery();
        }
        transaction.Commit();
    }

    public Section? Read(string name, SqliteTransaction? transaction = null)
    {
        using SqliteCommand command = Statement(name, transaction);
        command.CommandText = "SELECT Payload, Revision FROM Sections WHERE Household=$household AND Name=$name AND Contract=1";
        using SqliteDataReader result = command.ExecuteReader();
        return result.Read() ? new Section(result.GetString(0), result.GetInt64(1)) : null;
    }

    public bool Replace(string name, string payload, long revision)
    {
        using var document = JsonDocument.Parse(payload);
        if (!Valid(name, document.RootElement)) throw new InvalidDataException("Invalid household data.");
        using SqliteCommand command = Statement(name);
        command.CommandText = """
            UPDATE Sections SET Payload=$payload, Revision=Revision+1
            WHERE Household=$household AND Name=$name AND Revision=$revision AND Contract=1
            """;
        command.Parameters.AddWithValue("$payload", payload);
        command.Parameters.AddWithValue("$revision", revision);
        return command.ExecuteNonQuery() == 1;
    }

    private SqliteCommand Statement(string name, SqliteTransaction? transaction = null)
    {
        SqliteCommand command = db.CreateCommand();
        command.Transaction = transaction;
        command.Parameters.AddWithValue("$household", household);
        command.Parameters.AddWithValue("$name", name);
        return command;
    }
}
