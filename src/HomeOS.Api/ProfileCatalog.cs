using Microsoft.Data.Sqlite;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HomeOS.Api;

internal sealed class ProfileCatalog(HostingProfile profile)
{
    public static string[] ReadNames(string? payload, bool samples)
    {
        if (payload is null) return samples ? ["Alex", "Sam"] : [];
        string[] names = JsonSerializer.Deserialize<string[]>(payload) ?? [];
        if (names.Any(name => string.IsNullOrWhiteSpace(name) || name.Length > 80 || Reserved(name))
            || names.Distinct(StringComparer.OrdinalIgnoreCase).Count() != names.Length)
            throw new InvalidDataException("Invalid household profiles.");
        return names;
    }

    public static bool Reserved(string name) =>
        name.Equals("Family", StringComparison.OrdinalIgnoreCase) || name.Equals("Everyone", StringComparison.OrdinalIgnoreCase);

    internal ProfileSummary[] List()
    {
        using SqliteConnection connection = Open();
        using SqliteTransaction transaction = connection.BeginTransaction(deferred: true);
        var sections = new HouseholdSections(connection, profile.Household);
        return Read(sections, transaction);
    }

    internal ProfileSummary? Add(string name)
    {
        using SqliteConnection connection = Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        string[] names = ReadNames(sections.Read("people", transaction)?.Payload, profile.Samples);
        if (names.Contains(name, StringComparer.OrdinalIgnoreCase)) return null;

        JsonArray records = ReadRecords(sections, transaction);
        var member = new ProfileSummary(Guid.NewGuid().ToString("N"), name, true);
        records.Add(new JsonObject { ["key"] = member.Id, ["name"] = name });
        sections.SaveOwnedSection("people", JsonSerializer.Serialize(names.Append(name)), transaction);
        sections.SaveOwnedSection("profiles", records.ToJsonString(), transaction);
        transaction.Commit();
        return member;
    }

    internal ProfileChange ChangeName(string id, string? replacement)
    {
        using SqliteConnection connection = Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        ProfileSummary? member = Read(sections, transaction).FirstOrDefault(candidate => candidate.Id == id);
        if (member is null) return ProfileChange.Missing;
        if (!member.CanRemove) return ProfileChange.Protected;
        if (replacement == member.Name) return ProfileChange.Saved;

        string[] names = ReadNames(sections.Read("people", transaction)?.Payload, profile.Samples);
        if (replacement is not null && names.Contains(replacement, StringComparer.OrdinalIgnoreCase)
            && !member.Name.Equals(replacement, StringComparison.OrdinalIgnoreCase)) return ProfileChange.Duplicate;

        SaveName(sections, transaction, names, member, replacement);
        string next = replacement ?? "Family";
        CalendarOwnership.Transfer(connection, transaction, profile.Household, member.Name, next);
        StagedProfileReferences.Transfer(sections, transaction, member.Name, next, replacement is null);
        if (replacement is null) DashboardLayoutEndpoints.Forget(sections, transaction, member.Id);
        transaction.Commit();
        return ProfileChange.Saved;
    }

    private static void SaveName(HouseholdSections sections, SqliteTransaction transaction, string[] names, ProfileSummary member, string? replacement)
    {
        IEnumerable<string> changed = replacement is null
            ? names.Where(name => name != member.Name)
            : names.Select(name => name == member.Name ? replacement : name);
        JsonArray records = ReadRecords(sections, transaction);
        JsonObject? record = Record(records, member.Name);
        if (replacement is null)
        {
            if (record is not null) records.Remove(record);
        }
        else
        {
            if (record is null)
            {
                record = new JsonObject();
                records.Add(record);
            }

            record["key"] = member.Id;
            record["name"] = replacement;
        }

        sections.SaveOwnedSection("people", JsonSerializer.Serialize(changed), transaction);
        sections.SaveOwnedSection("profiles", records.ToJsonString(), transaction);
    }

    internal byte[]? Photo(string id)
    {
        using SqliteConnection connection = Open();
        using SqliteTransaction transaction = connection.BeginTransaction(deferred: true);
        var sections = new HouseholdSections(connection, profile.Household);
        ProfileSummary? member = Read(sections, transaction).FirstOrDefault(candidate => candidate.Id == id);
        return member is null ? null : ProfilePhoto.Decode(Text(Record(ReadRecords(sections, transaction), member.Name)?["photo"]));
    }

    internal bool SetPhoto(string id, string? photo)
    {
        using SqliteConnection connection = Open();
        using SqliteTransaction transaction = connection.BeginTransaction();
        var sections = new HouseholdSections(connection, profile.Household);
        ProfileSummary? member = Read(sections, transaction).FirstOrDefault(candidate => candidate.Id == id);
        if (member is null) return false;

        JsonArray records = ReadRecords(sections, transaction);
        JsonObject? record = Record(records, member.Name);
        if (record is null)
        {
            record = new JsonObject { ["key"] = member.Id, ["name"] = member.Name };
            records.Add(record);
        }

        record["photo"] = photo;
        sections.SaveOwnedSection("profiles", records.ToJsonString(), transaction);
        transaction.Commit();
        return true;
    }

    private static JsonObject? Record(JsonArray records, string name) =>
        records.OfType<JsonObject>().FirstOrDefault(record => Text(record["name"]) == name);

    private static bool HasPhoto(JsonArray records, string name) =>
        ProfilePhoto.Decode(Text(Record(records, name)?["photo"])) is not null;

    internal ProfileSummary[] Read(HouseholdSections sections, SqliteTransaction transaction)
    {
        string[] names = ReadNames(sections.Read("people", transaction)?.Payload, profile.Samples);
        JsonArray records = ReadRecords(sections, transaction);
        return [new("family", "Family", false, HasPhoto(records, "Family")), .. names.Select(name => new ProfileSummary(Key(records, name), name, true, HasPhoto(records, name)))];
    }

    private static JsonArray ReadRecords(HouseholdSections sections, SqliteTransaction transaction) =>
        JsonNode.Parse(sections.Read("profiles", transaction)?.Payload ?? "[]")?.AsArray() ?? [];

    private string Key(JsonArray records, string name)
    {
        string? key = Text(Record(records, name)?["key"]);
        if (IsLegacyKey(key) && records.OfType<JsonObject>().Count(record => Text(record["key"]) == key) == 1)
            return key!;
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{profile.Household:D}:{name}")))[..32].ToLowerInvariant();
    }

    private static bool IsLegacyKey(string? key) =>
        key is { Length: > 0 and <= 80 } && !key.Equals("family", StringComparison.OrdinalIgnoreCase)
        && key.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_');

    private static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue(out string? text) ? text : null;

    private SqliteConnection Open()
    {
        var connection = new SqliteConnection(profile.Connection);
        try { connection.Open(); return connection; }
        catch { connection.Dispose(); throw; }
    }
}
