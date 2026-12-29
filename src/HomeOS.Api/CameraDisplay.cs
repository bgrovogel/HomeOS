namespace HomeOS.Api;

internal sealed record CameraDisplay(Guid Id, Guid Version, string Name, string[] Cameras, bool Trusted)
{
    internal bool Allows(string? key) => Cameras.Contains(key, StringComparer.Ordinal);

    // A media handle without a camera key is checked against this grant's stream leases.
    internal bool PermitsResource(string? key) => key is null || Allows(key);

    internal static CameraDisplay Create(string[] cameras, bool trusted)
    {
        Guid id = Guid.NewGuid();
        return new(id, Guid.NewGuid(), $"Display {id.ToString("N")[..6]}", cameras, trusted);
    }
}
