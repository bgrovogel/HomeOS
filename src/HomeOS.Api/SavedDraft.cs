using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record SavedDraft(AppointmentDraft Draft, DateOnly[] Skipped)
{
    public Appointment Restore(string id) =>
        Draft.Build(id, Skipped.ToHashSet()) ?? throw new InvalidDataException("Invalid stored appointment.");
}
