using Microsoft.Extensions.Logging;

namespace HomeOS.Tests;

internal sealed class RecordedLogger(RecordedLogs logs) : ILogger
{
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

    public bool IsEnabled(LogLevel logLevel) => true;

    public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
        logs.Lines.Enqueue($"{logLevel} {formatter(state, exception)} {exception}");
}
