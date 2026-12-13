using System.Net;

namespace HomeOS.Api;

/// <summary>Recognizes the names that always reach the computer running HomeOS.</summary>
internal static class LoopbackHost
{
    /// <summary>Reports whether a host name or address, optionally in brackets, is localhost or a loopback IP address.</summary>
    public static bool IsLoopback(string host)
    {
        string name = host.Trim().Trim('[', ']');
        return name.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(name, out IPAddress? address) && IPAddress.IsLoopback(address));
    }
}
