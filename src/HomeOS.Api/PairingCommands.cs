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

        string target = $"household {profile.Household} in {profile.KeyRingDirectory}";
        if (!File.Exists(DeviceStore.FileFor(profile)))
        {
            output.WriteLine($"No hub data for {target}. Nothing changed. Use the hub's settings, or start the hub once.");
            return 1;
        }

        ServiceCollection services = new();
        KeyRing.Add(services, profile.KeyRingDirectory);
        using ServiceProvider provider = services.BuildServiceProvider();
        IDataProtectionProvider keys = provider.GetRequiredService<IDataProtectionProvider>();
        PairingCodes codes = new(profile, keys, TimeProvider.System);
        if (command == "new-pairing-code")
        {
            output.WriteLine(codes.Issue());
            output.WriteLine($"Enter this code within five minutes. It is for {target}.");
        }
        else
        {
            DeviceStore devices = new(profile, keys, TimeProvider.System);
            int count = devices.All().Count;
            devices.RemoveAll(codes.Cancel);
            output.WriteLine($"Removed every paired device ({count}) for {target}.");
        }

        return 0;
    }
}
