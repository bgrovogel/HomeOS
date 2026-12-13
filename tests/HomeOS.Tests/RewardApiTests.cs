using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class RewardApiTests
{
    private static readonly Uri Collection = new("/api/v1/household/rewards", UriKind.Relative);

    [Test]
    public async Task RedeemsOnceAndRefundsHistoricalPriceAfterRewardEdits()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri chores = new("/api/v1/household/chores", UriKind.Relative);
        using HttpResponseMessage chore = await client.PostAsJsonAsync(chores,
            new { name = "Dishes", person = "Alex", points = 5, start = "2028-02-29", repeat = "once" });
        using HttpResponseMessage earned = await client.PostAsJsonAsync(
            new Uri(chore.Headers.Location!.OriginalString + "/complete", UriKind.Relative), new { day = "2028-02-29" });
        using HttpResponseMessage reward = await client.PostAsJsonAsync(Collection, new { name = "Movie", points = 4 });
        // Prerequisite before reading the reward location.
        Assert.That(reward.StatusCode, Is.EqualTo(HttpStatusCode.Created), "A reward should be available for redemption.");
        Uri location = reward.Headers.Location!;

        // Act
        Uri redeem = new(location.OriginalString + "/redeem", UriKind.Relative);
        HttpResponseMessage[] attempts = await Task.WhenAll(
            client.PostAsJsonAsync(redeem, new { person = "Alex" }), client.PostAsJsonAsync(redeem, new { person = "Alex" }));
        using HttpResponseMessage first = attempts[0];
        using HttpResponseMessage second = attempts[1];
        using HttpResponseMessage edited = await client.PutAsJsonAsync(location, new { name = "Movie night", points = 8 });
        using JsonDocument? board = await client.GetFromJsonAsync<JsonDocument>(BoardFor("Alex"));
        JsonElement spend = board!.RootElement.GetProperty("history").EnumerateArray().Single(entry => entry.GetProperty("points").GetInt32() < 0);
        using HttpResponseMessage removed = await client.DeleteAsync(location);
        using HttpResponseMessage undone = await client.DeleteAsync(
            new Uri("/api/v1/household/rewards/history/" + spend.GetProperty("id").GetString(), UriKind.Relative));
        using JsonDocument? after = await client.GetFromJsonAsync<JsonDocument>(BoardFor("Alex"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(earned.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The chore must award points first.");
            Assert.That(attempts.Select(response => response.StatusCode), Is.EquivalentTo(new List<HttpStatusCode> { HttpStatusCode.NoContent, HttpStatusCode.Conflict }),
                "Concurrent redemptions must not overspend a household member's balance.");
            Assert.That(edited.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A reward's future price should remain editable.");
            Assert.That(board.RootElement.GetProperty("balance").GetInt64(), Is.EqualTo(1), "Only four original points should have been spent.");
            Assert.That(spend.GetProperty("points").GetInt32(), Is.EqualTo(-4), "History must retain the price at redemption.");
            Assert.That(removed.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Removing a reward should end future redemptions.");
            Assert.That(undone.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "An old redemption should remain refundable.");
            Assert.That(after!.RootElement.GetProperty("balance").GetInt64(), Is.EqualTo(5), "Refunds should restore the original cost.");
        }
    }

    [Test]
    public async Task InvalidRewardRequestsLeavePointsAndOffersAlone()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        Uri missing = new("/api/v1/household/rewards/missing", UriKind.Relative);
        Uri redeem = new(missing.OriginalString + "/redeem", UriKind.Relative);

        // Act
        using HttpResponseMessage invalid = await client.PostAsJsonAsync(Collection, new { name = "   ", points = 0 });
        using HttpResponseMessage board = await client.GetAsync(BoardFor("Unknown"));
        using HttpResponseMessage noOwner = await client.PostAsJsonAsync(redeem, new { person = (string?)null });
        using HttpResponseMessage noOffer = await client.PostAsJsonAsync(redeem, new { person = "Family" });
        using HttpResponseMessage update = await client.PutAsJsonAsync(missing, new { name = "Movie", points = 5 });
        using HttpResponseMessage refund = await client.DeleteAsync(new Uri("/api/v1/household/rewards/history/missing", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "An empty or zero-cost reward must be rejected.");
            Assert.That(board.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A points board must belong to a known profile.");
            Assert.That(noOwner.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Redemption must name a household profile.");
            Assert.That(noOffer.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "An unknown reward must not create a debit.");
            Assert.That(update.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Editing an unknown reward must not create it.");
            Assert.That(refund.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "An unknown redemption cannot be refunded.");
        }
    }

    private static Uri BoardFor(string owner) =>
        new("/api/v1/household/rewards?owner=" + Uri.EscapeDataString(owner), UriKind.Relative);
}
