namespace HomeOS.Api;

internal sealed class StoredAppointment
{
    public required Guid Household { get; init; }
    public required string Id { get; init; }
    public required string Payload { get; set; }
    public required string Tag { get; set; }
}
