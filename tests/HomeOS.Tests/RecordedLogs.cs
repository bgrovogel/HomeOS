using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace HomeOS.Tests;

// Captures formatted log lines so tests can check that secrets never reach logs.
internal sealed class RecordedLogs : ILoggerProvider
{
    public ConcurrentQueue<string> Lines { get; } = new();

    public ILogger CreateLogger(string categoryName) => new RecordedLogger(this);

    public void Dispose()
    {
    }
}
