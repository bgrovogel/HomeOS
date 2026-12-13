namespace HomeOS.Core;

/// <summary>Identifies what a typed or spoken household command asks HomeOS to do.</summary>
public enum CommandKind
{
    /// <summary>The command was not understood or cannot run. The intent message explains what to try.</summary>
    Unknown,

    /// <summary>Starts a browser timer.</summary>
    Timer,

    /// <summary>Adds items to the shared grocery list.</summary>
    Groceries,

    /// <summary>Proposes a new local calendar appointment for review.</summary>
    NewEvent,

    /// <summary>Proposes moving an existing local appointment for review.</summary>
    MoveEvent,

    /// <summary>Asks to operate a device. HomeOS refuses and sends nothing.</summary>
    Device,
}
