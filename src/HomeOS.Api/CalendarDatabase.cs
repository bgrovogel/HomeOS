using HomeOS.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using System.Text.Json;

namespace HomeOS.Api;

internal sealed record FeedLink(Guid Household, Guid Id, string Provider, string Owner, string ProtectedUrl);

internal sealed class StoredAppointment
{
    public required Guid Household { get; init; }
    public required string Id { get; init; }
    public required string Payload { get; set; }
    public required string Tag { get; set; }
}

internal sealed record SavedDraft(AppointmentDraft Draft, DateOnly[] Skipped)
{
    public Appointment Restore(string id) =>
        Draft.Build(id, Skipped.ToHashSet()) ?? throw new InvalidDataException("Invalid stored appointment.");
}

internal sealed class CalendarDatabase(DbContextOptions<CalendarDatabase> options, HostingProfile profile)
    : DbContext(options)
{
    private Guid Household => profile.Household;
    public DbSet<FeedLink> FeedLinks => Set<FeedLink>();
    public DbSet<StoredAppointment> Rows => Set<StoredAppointment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<FeedLink>().HasKey(row => new { row.Household, row.Id });
        modelBuilder.Entity<FeedLink>().HasQueryFilter(row => row.Household == Household);
        EntityTypeBuilder<StoredAppointment> entity = modelBuilder.Entity<StoredAppointment>();
        entity.HasKey(row => new { row.Household, row.Id });
        entity.HasQueryFilter(row => row.Household == Household);
        entity.Property(row => row.Tag).IsConcurrencyToken();
    }

    public string[] Owners()
    {
        if (profile.Samples) return ["Alex", "Sam"];
        string? payload = Database.SqlQuery<string>($"SELECT Payload AS Value FROM Sections WHERE Household={Household} AND Name='people' AND Contract=1").SingleOrDefault();
        string[] owners = payload == null ? [] : JsonSerializer.Deserialize<string[]>(payload) ?? [];
        if (owners.Any(name => string.IsNullOrWhiteSpace(name) || name.Length > 80 || name is "Family" or "Everyone")
            || owners.Distinct(StringComparer.OrdinalIgnoreCase).Count() != owners.Length)
            throw new InvalidDataException("Invalid household profiles.");
        return owners;
    }

    public void Seed()
    {
        foreach (Appointment item in PreviewAgenda.Seed)
        {
            Insert(item, new AppointmentDraft(item.Name, item.Person, item.Schedule.Start,
                item.Time, null, item.Schedule.Pattern.ToString(), item.Schedule.Until, null, null));
        }
        SaveChanges();
    }

    public StoredAppointment Insert(Appointment item, AppointmentDraft draft)
    {
        var row = new StoredAppointment { Id = item.Id, Household = Household, Payload = "", Tag = "" };
        Replace(row, item, draft);
        Rows.Add(row);
        return row;
    }

    public static void Replace(StoredAppointment row, Appointment item, AppointmentDraft draft)
    {
        row.Payload = JsonSerializer.Serialize(new SavedDraft(draft, item.Schedule.Skipped?.ToArray() ?? []));
        row.Tag = $"\"{Guid.NewGuid():N}\"";
    }

    public static SavedDraft Decode(StoredAppointment row) =>
        JsonSerializer.Deserialize<SavedDraft>(row.Payload) ?? throw new InvalidDataException("Missing appointment.");

    public Appointment[] Snapshot() =>
        Rows.AsNoTracking().AsEnumerable().Select(row => Decode(row).Restore(row.Id)).ToArray();
}
