using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class PairingCodesTests
{
    private static string Wrong(string code) => code == "00000000" ? "11111111" : "00000000";

    [Test]
    public void ACodeWorksOnce()
    {
        // Arrange
        using AccessFolder folder = new();
        string code = folder.Codes().Issue();

        // Act
        bool first = folder.Codes().Redeem(code);
        bool second = folder.Codes().Redeem(code);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(code, Does.Match("^[0-9]{8}$"), "A code should be eight digits a person can type.");
            Assert.That(first, Is.True, "A fresh code should pair, even after a restart.");
            Assert.That(second, Is.False, "A used code must not pair a second device.");
        }
    }

    [TestCase(299, true)]
    [TestCase(300, false)]
    public void ACodeExpiresAfterFiveMinutes(int seconds, bool accepted)
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string code = codes.Issue();

        // Act
        folder.Clock.Now = folder.Clock.Now.AddSeconds(seconds);
        bool redeemed = codes.Redeem(code);

        // Assert
        Assert.That(redeemed, Is.EqualTo(accepted), "A code should last five minutes.");
    }

    [Test]
    public void FiveWrongGuessesCancelTheCode()
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string code = codes.Issue();

        // Act
        for (int guess = 0; guess < 5; guess++) codes.Redeem(Wrong(code));
        bool redeemed = codes.Redeem(code);

        // Assert
        Assert.That(redeemed, Is.False, "Guessing should cancel the code.");
    }

    [Test]
    public void ANewCodeReplacesTheEarlierOne()
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string earlier = codes.Issue();
        string later = codes.Issue();

        // Act
        bool redeemed = earlier != later && codes.Redeem(earlier);

        // Assert
        Assert.That(redeemed, Is.False, "Only the latest code should pair.");
    }

    [Test]
    public async Task OnlyOneOfTwoSimultaneousRedemptionsSucceeds()
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string code = codes.Issue();

        // Act
        bool[] results = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => Task.Run(() => codes.Redeem(code))));

        // Assert
        Assert.That(results.Count(result => result), Is.EqualTo(1), "Exactly one device should pair with a code.");
    }

    [Test]
    public void ASetBackClockDoesNotReviveAnExpiredCode()
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string code = codes.Issue();
        folder.Clock.Now = folder.Clock.Now.AddMinutes(6);
        codes.Redeem(code);

        // Act
        folder.Clock.Now = folder.Clock.Now.AddMinutes(-6);
        bool redeemed = codes.Redeem(code);

        // Assert
        Assert.That(redeemed, Is.False, "An expired code should be gone for good.");
    }

    [Test]
    public void ASetBackClockDoesNotReviveAnUntriedCode()
    {
        // Arrange
        using AccessFolder folder = new();
        PairingCodes codes = folder.Codes();
        string code = codes.Issue();
        folder.Clock.Now = folder.Clock.Now.AddMinutes(6);

        // Act
        folder.Clock.Now = folder.Clock.Now.AddMinutes(-3);
        bool redeemed = codes.Redeem(code);

        // Assert
        Assert.That(redeemed, Is.False, "Six minutes have passed whatever the clock says.");
    }

    [Test]
    public void TheCodeCannotBeWorkedOutFromItsFile()
    {
        // Arrange
        using AccessFolder folder = new();

        // Act
        string code = folder.Codes().Issue();
        string stored = File.ReadAllText(Directory.GetFiles(folder.Directory, "pairing-*.code").Single());
        string digest = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code)));

        // Assert
        Assert.That(stored, Does.Not.Contain(digest).And.Not.Contain("Digest"), "Eight digits are too few to store unencrypted.");
    }
}
