using HomeOS.Api;
using Microsoft.AspNetCore.DataProtection;

namespace HomeOS.Tests;

/// <summary>A disposable key ring folder holding one household's access files.</summary>
internal sealed class AccessFolder : IDisposable
{
    private readonly EphemeralDataProtectionProvider keys = new();

    public string Directory { get; } = System.IO.Directory.CreateTempSubdirectory("homeos-access-").FullName;

    public SettableClock Clock { get; } = new();

    private HostingProfile Profile => new("Local", new Guid("11111111-1111-1111-1111-111111111111"), "", Directory);

    public DeviceStore Devices() => new(Profile, keys, Clock);

    public PairingCodes Codes() => new(Profile, keys, Clock);

    public void Dispose() => System.IO.Directory.Delete(Directory, true);
}
