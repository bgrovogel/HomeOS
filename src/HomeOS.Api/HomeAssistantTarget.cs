using System.Net;
using System.Net.Sockets;

namespace HomeOS.Api;

/// <summary>
/// Decides which addresses a Home Assistant link may point at. Home Assistant runs on the home network, so private, loopback
/// and local names stay allowed. Cloud metadata, link-local, unspecified, multicast and broadcast targets are refused, both in
/// the saved address and again for every address a name resolves to when connecting.
/// </summary>
internal static class HomeAssistantTarget
{
    private static readonly string[] MetadataNames = ["metadata.google.internal", "metadata.goog", "metadata", "instance-data"];

    /// <summary>Reports whether a host from a link address is a refused name or address.</summary>
    internal static bool Refuses(string host)
    {
        string name = host.Trim().Trim('[', ']').TrimEnd('.');
        if (IPAddress.TryParse(name, out IPAddress? address)) return Refuses(address);
        return MetadataNames.Contains(name, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>Reports whether an address is cloud metadata, link-local, unspecified, multicast or broadcast.</summary>
    internal static bool Refuses(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (address.AddressFamily == AddressFamily.InterNetworkV6) return RefusesV6(address);
        byte[] bytes = address.GetAddressBytes();
        return bytes[0] == 0 || (bytes[0] == 169 && bytes[1] == 254) || bytes[0] >= 224;
    }

    /// <summary>Reports whether an origin points to the same computer.</summary>
    internal static bool IsLoopback(Uri address) =>
        address.Host == "localhost" || (IPAddress.TryParse(address.DnsSafeHost, out IPAddress? ip) && IPAddress.IsLoopback(ip));

    /// <summary>Returns the addresses to try, refusing the whole name when any resolved address is refused.</summary>
    internal static IPAddress[] Allowed(IEnumerable<IPAddress> resolved)
    {
        IPAddress[] addresses = [.. resolved];
        if (addresses.Length == 0 || addresses.Any(Refuses))
            throw new HttpRequestException("The Home Assistant address resolves to a refused target.");
        return addresses;
    }

    /// <summary>Opens a connection after checking every resolved address; used by the Home Assistant transport.</summary>
    internal static async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken token)
    {
        string host = context.DnsEndPoint.Host;
        IPAddress[] resolved = IPAddress.TryParse(host, out IPAddress? literal) ? [literal] : await Dns.GetHostAddressesAsync(host, token);
        IPAddress[] allowed = Allowed(resolved);
        for (int index = 0; ; index++)
        {
            IPAddress candidate = allowed[index];
            var socket = new Socket(candidate.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(candidate, context.DnsEndPoint.Port), token);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (SocketException) when (index < allowed.Length - 1)
            {
                socket.Dispose();
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }
    }

    private static bool RefusesV6(IPAddress address)
    {
        byte[] bytes = address.GetAddressBytes();
        bool awsMetadata = bytes[0] == 0xfd && bytes[1] == 0x00 && bytes[2] == 0x0e && bytes[3] == 0xc2;
        return address.Equals(IPAddress.IPv6Any) || address.IsIPv6LinkLocal || address.IsIPv6Multicast || awsMetadata;
    }
}
