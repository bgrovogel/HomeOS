using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class DailyAgendaTests
{
    private static readonly DateOnly Day = new(2027, 3, 14);
    private static readonly TimeOnly Noon = new(12, 0);

    [TestCase("Everyone", "A,B,C,D,E,F")]
    [TestCase("Alex", "A,B,D,E")]
    [TestCase("Sam", "A,C,D,F")]
    [TestCase("Unknown", "A,D")]
    public void ProfileIncludesFamilyAndSelectedPersonFromBothSources(string owner, string expected)
    {
        // Arrange
        var schedule = new Recurrence(Day, RepeatPattern.None);
        Appointment[] local = [
            new("1", "B", "Alex", Noon, schedule),
            new("2", "D", "Family", Noon, schedule),
            new("3", "F", "Sam", Noon, schedule)
        ];
        ImportedEvent[] imports = [
            new("4", "E", "Alex", Noon, Day),
            new("5", "A", "Family", Noon, Day),
            new("6", "C", "Sam", Noon, Day)
        ];

        // Act
        IReadOnlyList<AgendaItem> items = DailyAgenda.ForDay(Day, owner, local, imports);

        // Assert
        Assert.That(items.Select(item => item.Name), Is.EqualTo(expected.Split(',')),
            "The agenda should match the expected order and filtering for this owner.");
    }

    [Test]
    public void OccurrencesKeepSeriesIdentityAndImportedRecordsStayReadOnly()
    {
        // Arrange
        var series = new Recurrence(Day.AddDays(-7), RepeatPattern.Weekly);
        var exception = new Recurrence(Day.AddDays(-2), RepeatPattern.Daily, Skipped: new HashSet<DateOnly> { Day });
        Appointment[] local = [
            new("1", "Practice", "Alex", Noon, series),
            new("2", "Skipped", "Alex", Noon, exception)
        ];
        ImportedEvent[] imports = [
            new("3", "Closed", "Family", null, Day),
            new("4", "Other date", "Alex", null, Day.AddDays(1)),
            new("5", "Breakfast", "Alex", new TimeOnly(7, 30), Day)
        ];

        // Act
        IReadOnlyList<AgendaItem> items = DailyAgenda.ForDay(Day, "Alex", local, imports);

        // Assert
        AgendaItem[] expected = [
            new("3", "Closed", "Family", null, Day, true),
            new("5", "Breakfast", "Alex", new TimeOnly(7, 30), Day, true),
            new("1", "Practice", "Alex", Noon, Day, false)
        ];
        Assert.That(items, Is.EqualTo(expected),
            "The agenda should preserve each occurrence ID, date and editability.");
    }
}
