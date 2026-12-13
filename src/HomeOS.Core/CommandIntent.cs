namespace HomeOS.Core;

/// <summary>The interpreted meaning of one household command. Interpreting never changes household data.</summary>
/// <param name="Kind">The requested action.</param>
/// <param name="Message">Guidance for commands that cannot run, otherwise null.</param>
public sealed record CommandIntent(CommandKind Kind, string? Message = null)
{
    /// <summary>Timer length in seconds, from 1 through 86,400.</summary>
    public int Seconds { get; init; }

    /// <summary>The spoken timer name, or null to let the client number the timer.</summary>
    public string? TimerName { get; init; }

    /// <summary>Grocery names in the order they were spoken.</summary>
    public IReadOnlyList<string> Items { get; init; } = [];

    /// <summary>The new appointment title, or the title of the appointment to move.</summary>
    public string? EventName { get; init; }

    /// <summary>The requested appointment date.</summary>
    public DateOnly? Day { get; init; }

    /// <summary>The requested start time, or null when none was given.</summary>
    public TimeOnly? Time { get; init; }
}
