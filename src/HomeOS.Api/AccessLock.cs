using System.Diagnostics;

namespace HomeOS.Api;

/// <summary>
/// Keeps the hub and the recovery commands from reading and writing an access file at the same time, which
/// would let one of them restore what the other removed.
/// </summary>
internal static class AccessLock
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(5);

    internal static FileStream Take(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        long started = Stopwatch.GetTimestamp();
        while (true)
        {
            try
            {
                return new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            }
            catch (IOException) when (Stopwatch.GetElapsedTime(started) < Patience)
            {
                Thread.Sleep(20);
            }
        }
    }
}
