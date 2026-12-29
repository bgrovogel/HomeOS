using Microsoft.AspNetCore.DataProtection;

namespace HomeOS.Api;

/// <summary>Recovery commands run on the hub, so losing every paired device never locks the household out.</summary>
internal static class PairingCommands
{
    public static bool Known(string command) => command is "new-pairing-code" or "remove-all-devices";

    /// <summary>Runs a command with the hub's own configuration and returns the process exit code.</summary>
    public static int Run(string command, IConfiguration configuration, TextWriter output)
    {
        var profile = HostingProfile.Load(configuration);
        if (!profile.RequiresPairing)
        {
            output.WriteLine("Pairing applies to the Local or Hybrid profile. Run this with the hub's settings.");
            return 1;
        }

        ServiceCollection services = new();
        KeyRing.Add(services, profile.KeyRingDirectory);
        using ServiceProvider provider = services.BuildServiceProvider();
        IDataProtectionProvider keys = provider.GetRequiredService<IDataProtectionProvider>();
        if (command == "new-pairing-code") output.WriteLine(new PairingCodes(profile, keys, TimeProvider.System).Issue());
        else
        {
            new DeviceStore(profile, keys, TimeProvider.System).RemoveAll(new PairingCodes(profile, keys, TimeProvider.System).Cancel);
            output.WriteLine("Removed every paired device.");
        }

        return 0;
    }
}
