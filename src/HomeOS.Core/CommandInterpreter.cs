using System.Globalization;
using System.Text.RegularExpressions;

namespace HomeOS.Core;

/// <summary>Interprets the legacy dashboard's typed and spoken command grammar.</summary>
public static partial class CommandInterpreter
{
    /// <summary>Guidance shown when a command is not recognized.</summary>
    public const string Examples = "Try one of the examples below. Include a day and use AM or PM for appointments.";

    /// <summary>Guidance shown for timer phrases the legacy timer refused.</summary>
    public const string TimerHint = "Try “Set a timer for 10 minutes”. Use the timer controls to pause or cancel.";

    /// <summary>Shown for device commands. HomeOS never operates devices from commands.</summary>
    public const string DeviceRefusal = "HomeOS does not control devices from commands. Nothing was sent to any device.";

    private const double LongestTimer = 86_400;
    private static readonly string[] SmallNumbers =
        "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".Split(' ');
    private static readonly string[] Weekdays = "sunday monday tuesday wednesday thursday friday saturday".Split(' ');

    /// <summary>Interprets one command relative to the household's current local date.</summary>
    /// <param name="text">The typed text or speech transcript.</param>
    /// <param name="today">The local date on the screen that sent the command.</param>
    public static CommandIntent Interpret(string text, DateOnly today)
    {
        string command = Courtesy().Replace(TrailingPunctuation().Replace(text.Trim(), ""), "");
        // Timers come first: "start the dryer timer" asks HomeOS for a countdown, not the dryer.
        if (TimerWord().IsMatch(command) && TimerLead().IsMatch(command)) return Timer(command);
        if (AsksForADevice(command)) return new(CommandKind.Device, DeviceRefusal);
        Match grocery = GroceryPhrase().Match(command);
        if (grocery.Success) return Groceries(grocery.Groups[1].Value);
        Match move = MovePhrase().Match(command);
        if (move.Success) return Move(move.Groups[1].Value, move.Groups[2].Value, today);
        if (ScheduleLead().IsMatch(command) && NewEvent(command, today) is { } created) return created;
        return new(CommandKind.Unknown, Examples);
    }

    // Guidance for the person asking, not a safety gate: see ENGINEERING.md before adding any device action.
    private static bool AsksForADevice(string command)
    {
        // Speech and pasted text can carry full-width letters.
        string plain = string.Concat(command.Select(letter => letter is >= '\uFF01' and <= '\uFF5E' ? (char)(letter - 0xFEE0) : letter));
        return DevicePhrase().IsMatch(Politeness().Replace(plain, ""));
    }

    private static CommandIntent Timer(string command)
    {
        double seconds = 0;
        foreach (Match part in Duration().Matches(SpokenNumbers(command)))
            seconds += double.Parse(part.Groups[1].Value, CultureInfo.InvariantCulture) * UnitSeconds(part.Groups[2].Value);
        if (seconds is 0 or > LongestTimer || TimerRefusal().IsMatch(command)) return new(CommandKind.Unknown, TimerHint);
        Match name = TimerName().Match(command);
        return new(CommandKind.Timer) { Seconds = (int)seconds, TimerName = name.Success ? name.Groups[1].Value : null };
    }

    private static int UnitSeconds(string unit) => char.ToLowerInvariant(unit[0]) switch
    {
        'h' => 3600,
        'm' => 60,
        _ => 1,
    };

    private static CommandIntent Groceries(string spoken)
    {
        string[] items = GrocerySeparator().Split(spoken).Select(item => item.Trim()).Where(item => item.Length > 0).ToArray();
        return items.Length == 0 ? new(CommandKind.Unknown, Examples) : new(CommandKind.Groceries) { Items = items };
    }

    // The calendar still checks the title before an unclear destination is reported, as in the legacy dashboard.
    private static CommandIntent Move(string title, string destination, DateOnly today)
    {
        (DateOnly Day, TimeOnly? Time, string Name)? found = When(destination, today);
        bool clear = found is { Name.Length: 0 };
        return new(CommandKind.MoveEvent) { EventName = title, Day = clear ? found!.Value.Day : null, Time = clear ? found!.Value.Time : null };
    }

    private static CommandIntent? NewEvent(string command, DateOnly today)
    {
        string rest = CalendarSuffix().Replace(ScheduleLead().Replace(command, "", 1), "", 1);
        (DateOnly Day, TimeOnly? Time, string Name)? found = When(rest, today);
        if (found is not { Name.Length: > 0 } proposal) return null;
        return new(CommandKind.NewEvent) { EventName = proposal.Name, Day = proposal.Day, Time = proposal.Time };
    }

    private static (DateOnly Day, TimeOnly? Time, string Name)? When(string phrase, DateOnly today)
    {
        Match when = DayWord().Match(phrase);
        if (!when.Success || Resolve(when.Groups[1].Value.ToLowerInvariant(), today) is not { } day) return null;
        string rest = TrailingConnector().Replace(phrase.Remove(when.Index, when.Length).Trim(), "").Trim();
        Match clock = ClockPhrase().Match(rest);
        TimeOnly? time = null;
        if (clock.Success)
        {
            if (Clock(clock) is not { } parsed) return null;
            time = parsed;
            rest = rest[..clock.Index].Trim();
        }

        return (day, time, TitleConnector().Replace(rest, "").Trim());
    }

    private static DateOnly? Resolve(string word, DateOnly today)
    {
        if (word == "today") return today;
        if (word == "tomorrow") return today.AddDays(1);
        if (word.Contains('-'))
            return DateOnly.TryParseExact(word, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly date) ? date : null;
        int weekday = Array.IndexOf(Weekdays, word);
        return today.AddDays((weekday - (int)today.DayOfWeek + 7) % 7);
    }

    private static TimeOnly? Clock(Match clock)
    {
        if (!int.TryParse(SpokenNumbers(clock.Groups[1].Value), NumberStyles.None, CultureInfo.InvariantCulture, out int hour)) return null;
        int minute = clock.Groups[2].Success ? int.Parse(clock.Groups[2].Value, CultureInfo.InvariantCulture) : 0;
        bool meridiem = clock.Groups[3].Success;
        if (hour > 23 || minute > 59 || meridiem && hour is < 1 or > 12) return null;
        if (meridiem) hour = hour % 12 + (char.ToLowerInvariant(clock.Groups[3].Value[0]) == 'p' ? 12 : 0);
        return new TimeOnly(hour, minute);
    }

    private static string SpokenNumbers(string text)
    {
        string numbers = NumberWord().Replace(text, word => NumberValue(word.Value.ToLowerInvariant()).ToString(CultureInfo.InvariantCulture));
        return CompoundNumber().Replace(numbers, "$1$2");
    }

    private static int NumberValue(string word) => word switch
    {
        "a" or "an" => 1,
        "thirty" => 30,
        "forty" => 40,
        "fifty" => 50,
        "sixty" => 60,
        _ => Array.IndexOf(SmallNumbers, word),
    };

    [GeneratedRegex("[.?!]+$")]
    private static partial Regex TrailingPunctuation();

    [GeneratedRegex(@"^(?:hey )?home\s*os[, ]+|^please ", RegexOptions.IgnoreCase)]
    private static partial Regex Courtesy();

    [GeneratedRegex(@"^(?:(?:hey\s+)?home\s*os[,\s]+|please\s+|(?:can|could|would|will)\s+you\s+)+", RegexOptions.IgnoreCase)]
    private static partial Regex Politeness();

    [GeneratedRegex(@"^(?:(?:turn|switch)\s+(?:on|off)\b|(?:turn|switch)\s+.+\s+(?:on|off)$|(?:lock|unlock|open|close|dim|brighten|arm|disarm|raise|lower|activate|deactivate)\s|(?:start|stop|pause|run)\s+(?:(?:the|my)\s+)?(?:robot\s+)?(?:vacuum|sprinklers?|dishwasher|washer|dryer|fan)\b(?!\s+timer)|set\s+(?:(?:the|my)\s+)?(?:thermostat|temperature|lights?|ac|heat(?:ing)?|fan)\b)", RegexOptions.IgnoreCase)]
    private static partial Regex DevicePhrase();

    [GeneratedRegex(@"\btimer\b", RegexOptions.IgnoreCase)]
    private static partial Regex TimerWord();

    [GeneratedRegex("^(?:start|set|timer|[0-9])", RegexOptions.IgnoreCase)]
    private static partial Regex TimerLead();

    [GeneratedRegex(@"\b([0-9]+)\s*[- ]?\s*(hours?|minutes?|seconds?|mins?|secs?)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Duration();

    [GeneratedRegex(@"\b(?:cancel|stop|pause|remove|half|quarter)\b", RegexOptions.IgnoreCase)]
    private static partial Regex TimerRefusal();

    [GeneratedRegex(@"\b(?:called|named)\s+(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex TimerName();

    [GeneratedRegex(@"^(?:add|put)\s+(.+?)\s+(?:on|to|onto)\s+(?:(?:my|our|the|like)\s+)?(?:(?:grocery|shopping|food)\s+list|groceries|list)$", RegexOptions.IgnoreCase)]
    private static partial Regex GroceryPhrase();

    [GeneratedRegex(@",\s*(?:and )?|\s+and\s+", RegexOptions.IgnoreCase)]
    private static partial Regex GrocerySeparator();

    [GeneratedRegex("^(?:move|reschedule|update) (.+?) to (.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex MovePhrase();

    [GeneratedRegex("^(?:add|schedule|create) (?:an? event (?:called )?)?", RegexOptions.IgnoreCase)]
    private static partial Regex ScheduleLead();

    [GeneratedRegex(@"\s+to (?:my |our |the )?calendar\b", RegexOptions.IgnoreCase)]
    private static partial Regex CalendarSuffix();

    [GeneratedRegex(@"\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|[0-9]{4}-[0-9]{2}-[0-9]{2})\b", RegexOptions.IgnoreCase)]
    private static partial Regex DayWord();

    [GeneratedRegex(@"\b(?:on|for)\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex TrailingConnector();

    [GeneratedRegex(@"\s+(?:on|for)$", RegexOptions.IgnoreCase)]
    private static partial Regex TitleConnector();

    [GeneratedRegex(@"\bat\s+(\w+)(?::([0-9]{2}))?\s*([ap]\.?\s*m\.?)?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ClockPhrase();

    [GeneratedRegex(@"\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|a|an)\b", RegexOptions.IgnoreCase)]
    private static partial Regex NumberWord();

    [GeneratedRegex(@"\b([2-5])0[ -]([1-9])\b")]
    private static partial Regex CompoundNumber();
}
