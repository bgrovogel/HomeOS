using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class RecurrenceTests
{
    [TestCase((RepeatPattern)99, 0, true)]
    [TestCase((RepeatPattern)99, 1, false)]
    [TestCase(RepeatPattern.None, 0, true)]
    [TestCase(RepeatPattern.None, 1, false)]
    [TestCase(RepeatPattern.Daily, -1, false)]
    [TestCase(RepeatPattern.Daily, 0, true)]
    [TestCase(RepeatPattern.Daily, 1, true)]
    [TestCase(RepeatPattern.Weekdays, 0, true)]
    [TestCase(RepeatPattern.Weekdays, 1, false)]
    [TestCase(RepeatPattern.Weekdays, 2, false)]
    [TestCase(RepeatPattern.Weekdays, 3, true)]
    [TestCase(RepeatPattern.Weekly, 7, true)]
    [TestCase(RepeatPattern.Weekly, 8, false)]
    [TestCase(RepeatPattern.Monthly, 28, false)]
    [TestCase(RepeatPattern.Monthly, 59, true)]
    public void OccursOnMatchesHouseholdCalendar(RepeatPattern pattern, int offset, bool expected)
    {
        // Arrange
        var start = new DateOnly(2025, 1, 31);
        var schedule = new Recurrence(start, pattern);
        DateOnly day = start.AddDays(offset);

        // Act
        bool actual = schedule.OccursOn(day);

        // Assert
        Assert.That(actual, Is.EqualTo(expected), "The recurrence should include only the requested dates.");
    }

    [TestCase(0, true)]
    [TestCase(1, false)]
    [TestCase(2, true)]
    [TestCase(3, false)]
    public void OccursOnHonorsExceptionsAndInclusiveEnd(int offset, bool expected)
    {
        // Arrange
        var start = new DateOnly(2027, 3, 13);
        var schedule = new Recurrence(start, RepeatPattern.Daily, start.AddDays(2),
            new HashSet<DateOnly> { start.AddDays(1) });
        DateOnly day = start.AddDays(offset);

        // Act
        bool actual = schedule.OccursOn(day);

        // Assert
        Assert.That(actual, Is.EqualTo(expected), "The recurrence should honor range and exception rules.");
    }
}
