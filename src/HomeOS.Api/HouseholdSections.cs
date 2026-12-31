using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HomeOS.Api;

// Staging boundary for the original Node household document. No HTTP access.
internal sealed class HouseholdSections(SqliteConnection connection, Guid household)
{
    private const string Fingerprint = "$source";

    private static readonly Dictionary<string, JsonValueKind> SectionKinds = new(StringComparer.Ordinal)
    {
        ["meals"] = JsonValueKind.Object,
        ["portions"] = JsonValueKind.Object,
        ["feedOwners"] = JsonValueKind.Object,
        ["items"] = JsonValueKind.Array,
        ["recipes"] = JsonValueKind.Array,
        ["events"] = JsonValueKind.Array,
        ["people"] = JsonValueKind.Array,
        ["profiles"] = JsonValueKind.Array,
        ["chores"] = JsonValueKind.Array,
        ["ledger"] = JsonValueKind.Array,
        ["rewards"] = JsonValueKind.Array,
    };

    private static bool Valid(string name, JsonElement value) => name switch
    {
        "rev" => value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out long revision) && revision >= 0,
        "profileColors" => value.ValueKind is JsonValueKind.Array or JsonValueKind.Object,
        _ => SectionKinds.TryGetValue(name, out JsonValueKind expected) && value.ValueKind == expected,
    };

    internal static void Stage(string source, string target, Guid household)
    {
        using var staging = new SqliteConnection("Data Source=:memory:");
        staging.Open();
        Schema.Upgrade(staging);
        var sections = new HouseholdSections(staging, household);
        sections.Import(File.ReadAllText(source));
        DbContextOptions<CalendarDatabase> options = new DbContextOptionsBuilder<CalendarDatabase>().UseSqlite(staging).Options;
        using var calendar = new CalendarDatabase(options, new HostingProfile("Local", household, staging.ConnectionString));
        LegacyCalendar.ConvertEvents(calendar, sections.Read("events")!.Payload);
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
        using SqliteTransaction transaction = connection.BeginTransaction();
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

    private static readonly HashSet<string> WritableSections = new(StringComparer.Ordinal)
    {
        "people", "profiles", "events", "chores", "ledger", "feedOwners", "profileColors", "rewards", "items",
        "recipes", "meals", "portions", "homeAssistant",
        "dashboardLayouts",
    };

    internal void SaveOwnedSection(string name, string payload, SqliteTransaction transaction)
    {
        if (!WritableSections.Contains(name)) throw new ArgumentException("Expected a writable household section.", nameof(name));
        using SqliteCommand command = Statement(name, transaction);
        command.CommandText = """
            INSERT INTO Sections (Household, Name, Payload, Revision, Contract)
            VALUES ($household, $name, $payload, 1, 1)
            ON CONFLICT (Household, Name) DO UPDATE SET Payload = excluded.Payload, Revision = Sections.Revision + 1
            """;
        command.Parameters.AddWithValue("$payload", payload);
        command.ExecuteNonQuery();
    }

    private SqliteCommand Statement(string name, SqliteTransaction? transaction = null)
    {
        SqliteCommand command = connection.CreateCommand();
        command.Transaction = transaction;
        command.Parameters.AddWithValue("$household", household);
        command.Parameters.AddWithValue("$name", name);
        return command;
    }
}
