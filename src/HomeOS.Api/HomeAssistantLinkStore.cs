using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace HomeOS.Api;

/// <summary>Keeps the household Home Assistant link in its own section with the secret protected.</summary>
internal sealed class HomeAssistantLinkStore(HostingProfile profile, IDataProtectionProvider protection)
{
    private const string SectionName = "homeAssistant";
    private readonly IDataProtector protector = protection.CreateProtector("HomeOS.HA.v1", profile.Household.ToString("N"));

    internal string Protect(string secret) => protector.Protect(secret);

    internal string Unprotect(string secret) => protector.Unprotect(secret);

    internal string ProtectAccount(string origin, string clientId, string refreshToken) =>
        AccountProtector(origin, clientId).Protect(refreshToken);

    internal string UnprotectAccount(HomeAssistantLink link) => link.AddressFromSettings
        ? AccountProtector(link.Url, link.ClientId!).Unprotect(link.Secret)
        : Unprotect(link.Secret);

    private IDataProtector AccountProtector(string origin, string clientId) =>
        protector.CreateProtector("account-origin", origin, clientId);

    internal HomeAssistantLink? Read()
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        Section? current = new HouseholdSections(connection, profile.Household).Read(SectionName);
        return current is null ? null : JsonSerializer.Deserialize<HomeAssistantLink>(current.Payload, JsonSerializerOptions.Web);
    }

    internal void Save(HomeAssistantLink? link)
    {
        using var connection = new SqliteConnection(profile.Connection);
        connection.Open();
        using (SqliteCommand scrub = connection.CreateCommand())
        {
            // Zero freed pages so a replaced or removed protected secret cannot be recovered from the file.
            scrub.CommandText = "PRAGMA secure_delete = ON";
            scrub.ExecuteNonQuery();
        }
        using SqliteTransaction transaction = connection.BeginTransaction();
        new HouseholdSections(connection, profile.Household)
            .SaveOwnedSection(SectionName, JsonSerializer.Serialize(link, JsonSerializerOptions.Web), transaction);
        transaction.Commit();
    }
}
