using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class CommandInterpreterTests
{
    // Tuesday, so weekday names resolve forward within the same week.
    private static readonly DateOnly Today = new(2028, 2, 29);
    private const string TimerHint = "Try “Set a timer for 10 minutes”. Use the timer controls to pause or cancel.";
    private const string DeviceRefusal = "HomeOS does not control devices from commands. Nothing was sent to any device.";

    [TestCase("Set a timer for 10 minutes", 600, null)]
    [TestCase("Hey HomeOS, set a timer for one hour and twenty five minutes called Pasta.", 5100, "Pasta")]
    [TestCase("please start a timer for 90 seconds named tea", 90, "tea")]
    [TestCase("homeos timer 2 hours 30 mins", 9000, null)]
    [TestCase("5 minute timer", 300, null)]
    [TestCase("set a timer for twenty-five secs!", 25, null)]
    [TestCase("Set a timer for an hour", 3600, null)]
    [TestCase("set a timer for 24 hours", 86400, null)]
    [TestCase("Set a TIMER for 1 sec", 1, null)]
    [TestCase("set a timer for fifty-nine minutes", 3540, null)]
    [TestCase("set a timer for thirty seconds", 30, null)]
    [TestCase("set a timer for forty minutes", 2400, null)]
    [TestCase("set a timer for sixty seconds", 60, null)]
    public void StartsTimersFromLegacyPhrases(string text, int seconds, string? name)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(intent.Kind, Is.EqualTo(CommandKind.Timer), "A timer request should start a timer.");
            Assert.That(intent.Seconds, Is.EqualTo(seconds), "Every spoken duration should be added together.");
            Assert.That(intent.TimerName, Is.EqualTo(name), "Only a called or named phrase should name the timer.");
            Assert.That(intent.Message, Is.Null, "A valid timer needs no guidance.");
        }
    }

    // As in the legacy grammar, "a" and "an" read as the number one wherever a number is spoken.
    [TestCase("schedule call today at a pm")]
    [TestCase("schedule call today at an pm")]
    public void ReadsAnArticleAsOneInAClockTime(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent.Time, Is.EqualTo(new TimeOnly(13, 0)), "The article should read as one o'clock.");
    }

    [TestCase("Set a timer for 25 hours")]
    [TestCase("set a timer for half an hour")]
    [TestCase("set a timer for a quarter hour")]
    [TestCase("set a timer")]
    [TestCase("start timer stop after 5 minutes")]
    [TestCase("set timer to pause 1 minute")]
    [TestCase("timer remove 3 minutes")]
    [TestCase("set a timer to cancel 2 minutes")]
    [TestCase("set a timer for zero minutes")]
    public void RejectsTimerPhrasesThatTheLegacyTimerRefused(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent, Is.EqualTo(new CommandIntent(CommandKind.Unknown, TimerHint)), "Unsupported timer phrases should explain the timer grammar.");
    }

    [TestCase("ten minute timer")]
    [TestCase("cancel the timer")]
    [TestCase("what's the weather")]
    [TestCase("")]
    [TestCase("   ")]
    [TestCase("add soap to the hardware list")]
    [TestCase("add , to list")]
    [TestCase("schedule tomorrow")]
    [TestCase("create recital 2028-02-30")]
    [TestCase("create recital 2028-13-01")]
    [TestCase("Schedule lunch Tuesday at noon")]
    [TestCase("schedule call today at 13 pm")]
    [TestCase("schedule call today at 0 am")]
    [TestCase("schedule call today at 24")]
    [TestCase("schedule call today at 7:60")]
    [TestCase("schedule soccer")]
    [TestCase("hello schedule soccer tomorrow")]
    public void ExplainsTheExamplesForUnrecognizedCommands(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent, Is.EqualTo(new CommandIntent(CommandKind.Unknown, CommandInterpreter.Examples)), "Unrecognized commands should point to the examples.");
    }

    [TestCase("Add milk and eggs to my grocery list", new[] { "milk", "eggs" })]
    [TestCase("put bread, butter, and jam on the shopping list.", new[] { "bread", "butter", "jam" })]
    [TestCase("add apples onto groceries", new[] { "apples" })]
    [TestCase("Please add rice to list", new[] { "rice" })]
    [TestCase("add flour,sugar to our food list", new[] { "flour", "sugar" })]
    [TestCase("ADD Low-salt broth AND oats TO LIKE GROCERY LIST", new[] { "Low-salt broth", "oats" })]
    [TestCase("add tea, , and honey to groceries", new[] { "tea", "honey" })]
    public void SplitsGroceryAdditionsLikeTheLegacyDashboard(string text, string[] items)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(intent.Kind, Is.EqualTo(CommandKind.Groceries), "A list phrase should add groceries.");
            Assert.That(intent.Items, Is.EqualTo(items), "Commas and the word and should separate grocery names.");
        }
    }

    [TestCase("Schedule soccer tomorrow at 5 PM", "soccer", "2028-03-01", "17:00")]
    [TestCase("add an event called Dentist on Friday at 9:30 a.m. to my calendar", "Dentist", "2028-03-03", "09:30")]
    [TestCase("Create piano lesson 2028-03-10", "piano lesson", "2028-03-10", null)]
    [TestCase("schedule call today at 13:15", "call", "2028-02-29", "13:15")]
    [TestCase("schedule late call today at 12 am", "late call", "2028-02-29", "00:00")]
    [TestCase("schedule lunch today at 12 pm", "lunch", "2028-02-29", "12:00")]
    [TestCase("schedule dinner today at seven p m", "dinner", "2028-02-29", "19:00")]
    [TestCase("Schedule dinner for Monday", "dinner", "2028-03-06", null)]
    [TestCase("schedule yoga tuesday", "yoga", "2028-02-29", null)]
    [TestCase("schedule brunch Sunday at 10 to the calendar", "brunch", "2028-03-05", "10:00")]
    [TestCase("add a event Movie night Saturday at 8 PM", "Movie night", "2028-03-04", "20:00")]
    [TestCase("schedule swim wednesday at 0", "swim", "2028-03-01", "00:00")]
    [TestCase("schedule swim thursday at 23:59", "swim", "2028-03-02", "23:59")]
    [TestCase("schedule check-up on 2028-12-31 at 1 PM", "check-up", "2028-12-31", "13:00")]
    public void ProposesNewAppointmentsForReview(string text, string name, string day, string? time)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(intent.Kind, Is.EqualTo(CommandKind.NewEvent), "A scheduling phrase should propose an appointment.");
            Assert.That(intent.EventName, Is.EqualTo(name), "The remaining words should become the title.");
            Assert.That(intent.Day, Is.EqualTo(DateOnly.Parse(day, System.Globalization.CultureInfo.InvariantCulture)), "The day word should resolve from today.");
            Assert.That(intent.Time, Is.EqualTo(time is null ? (TimeOnly?)null : TimeOnly.Parse(time, System.Globalization.CultureInfo.InvariantCulture)), "The start time should use a 24-hour clock.");
        }
    }

    [TestCase("Move soccer to Friday at 6 PM", "soccer", "2028-03-03", "18:00")]
    [TestCase("reschedule Dentist to tomorrow", "Dentist", "2028-03-01", null)]
    [TestCase("update Piano lesson to 2028-03-09 at 4:15 pm", "Piano lesson", "2028-03-09", "16:15")]
    public void ProposesMovingAnAppointmentForReview(string text, string name, string day, string? time)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(intent.Kind, Is.EqualTo(CommandKind.MoveEvent), "A move phrase should propose a change.");
            Assert.That(intent.EventName, Is.EqualTo(name), "The appointment title should be matched later by the calendar.");
            Assert.That(intent.Day, Is.EqualTo(DateOnly.Parse(day, System.Globalization.CultureInfo.InvariantCulture)), "The destination day should resolve from today.");
            Assert.That(intent.Time, Is.EqualTo(time is null ? (TimeOnly?)null : TimeOnly.Parse(time, System.Globalization.CultureInfo.InvariantCulture)), "A missing time should keep the original time.");
        }
    }

    [TestCase("move soccer to the park")]
    [TestCase("move soccer to Friday with Sam")]
    [TestCase("move soccer to Friday at 25")]
    public void LeavesUnclearMoveDestinationsForTheCalendarToReport(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent, Is.EqualTo(new CommandIntent(CommandKind.MoveEvent) { EventName = "soccer" }), "The legacy dashboard checked the title before reporting an unclear destination.");
    }

    [TestCase("turn on the kitchen lights")]
    [TestCase("Turn the porch light off")]
    [TestCase("switch off the fan")]
    [TestCase("unlock the front door")]
    [TestCase("Lock the back door")]
    [TestCase("open the garage")]
    [TestCase("close the blinds")]
    [TestCase("set the thermostat to 68")]
    [TestCase("Set temperature to 70")]
    public void RefusesDeviceCommandsWithoutSendingAnything(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent, Is.EqualTo(new CommandIntent(CommandKind.Device, DeviceRefusal)), "Device control is not available from commands.");
    }

    [TestCase("Can you turn on the lights")]
    [TestCase("could you unlock the front door?")]
    [TestCase("Hey HomeOS, can you please turn off the fan")]
    [TestCase("Please lock the back door")]
    [TestCase("start the vacuum")]
    [TestCase("arm the alarm")]
    [TestCase("disarm the alarm")]
    [TestCase("raise the blinds")]
    [TestCase("set the lights to 50%")]
    [TestCase("set the AC to 68")]
    [TestCase("activate scene movie night")]
    [TestCase("run the sprinklers")]
    [TestCase("ｔｕｒｎ ｏｎ the lights")]
    [TestCase("TURN\u00a0ON the Lights")]
    [TestCase("Lock the door and add milk to my grocery list")]
    public void RefusesPoliteAndOtherWordingsOfDeviceCommands(string text)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent, Is.EqualTo(new CommandIntent(CommandKind.Device, DeviceRefusal)), "A device request should say that nothing was sent.");
    }

    [TestCase("add unlock the front door to my grocery list", CommandKind.Groceries)]
    [TestCase("schedule unlock the front door tomorrow at 5 PM", CommandKind.NewEvent)]
    [TestCase("start a timer for 5 minutes", CommandKind.Timer)]
    [TestCase("set a timer for 10 minutes called lights", CommandKind.Timer)]
    [TestCase("start the dryer timer for 45 minutes", CommandKind.Timer)]
    [TestCase("start my washer timer for 30 minutes", CommandKind.Timer)]
    [TestCase("start dishwasher timer for 1 hour", CommandKind.Timer)]
    [TestCase("set my fan timer for 20 minutes", CommandKind.Timer)]
    [TestCase("set the heat timer for 10 minutes", CommandKind.Timer)]
    [TestCase("set lights timer for 5 minutes", CommandKind.Timer)]
    [TestCase("stop the washer timer", CommandKind.Unknown)]
    public void KeepsDeviceWordsInsideOtherRequestsHarmless(string text, CommandKind expected)
    {
        // Arrange
        string command = text;

        // Act
        CommandIntent intent = CommandInterpreter.Interpret(command, Today);

        // Assert
        Assert.That(intent.Kind, Is.EqualTo(expected), "A device word inside a list item or a title is only text.");
    }
}
