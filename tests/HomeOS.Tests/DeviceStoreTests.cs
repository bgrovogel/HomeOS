using HomeOS.Api;

namespace HomeOS.Tests;

[TestFixture]
public sealed class DeviceStoreTests
{
    [Test]
    public void ADeviceIsAcceptedByItsSecretAfterARestart()
    {
        // Arrange
        using AccessFolder folder = new();
        string secret = folder.Devices().Add("Kitchen Pi");

        // Act
        PairedDevice? found = folder.Devices().Accept(secret);

        // Assert
        Assert.That(found?.Name, Is.EqualTo("Kitchen Pi"), "A paired device should stay paired when the hub restarts.");
    }

    [TestCase(89, true)]
    [TestCase(90, false)]
    public void ADeviceUnusedForNinetyDaysIsRefused(int days, bool accepted)
    {
        // Arrange
        using AccessFolder folder = new();
        DeviceStore store = folder.Devices();
        string secret = store.Add("Phone");

        // Act
        folder.Clock.Now = folder.Clock.Now.AddDays(days);
        PairedDevice? found = store.Accept(secret);

        // Assert
        Assert.That(found is not null, Is.EqualTo(accepted), "A device should lapse after ninety days without use.");
    }

    [Test]
    public void UseKeepsADevicePaired()
    {
        // Arrange
        using AccessFolder folder = new();
        DeviceStore store = folder.Devices();
        string secret = store.Add("Phone");
        folder.Clock.Now = folder.Clock.Now.AddDays(60);
        store.Accept(secret);

        // Act
        folder.Clock.Now = folder.Clock.Now.AddDays(60);
        PairedDevice? found = folder.Devices().Accept(secret);

        // Assert
        Assert.That(found, Is.Not.Null, "Each use should restart the ninety days, across restarts.");
    }

    [Test]
    public void ARemovedDeviceIsRefused()
    {
        // Arrange
        using AccessFolder folder = new();
        DeviceStore running = folder.Devices();
        string secret = running.Add("Phone");
        Guid id = running.All().Single().Id;

        // Act
        bool removed = folder.Devices().Remove(id);
        PairedDevice? found = running.Accept(secret);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(removed, Is.True, "The listed device should be removable.");
            Assert.That(found, Is.Null, "A running hub should see a removal made by another process.");
        }
    }

    [Test]
    public void ADamagedDeviceFileRefusesEveryone()
    {
        // Arrange
        using AccessFolder folder = new();
        string secret = folder.Devices().Add("Phone");
        File.WriteAllText(Directory.GetFiles(folder.Directory, "devices-*.bin").Single(), "damaged");
        DeviceStore store = folder.Devices();

        // Act
        PairedDevice? found = store.Accept(secret);
        string replacement = store.Add("Phone again");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(found, Is.Null, "A device list that cannot be read must admit nobody.");
            Assert.That(store.Accept(replacement), Is.Not.Null, "Pairing again should recover from a damaged list.");
        }
    }

    [Test]
    public void TheFileHoldsNoSecret()
    {
        // Arrange
        using AccessFolder folder = new();

        // Act
        string secret = folder.Devices().Add("Phone");
        string stored = File.ReadAllText(Directory.GetFiles(folder.Directory, "devices-*.bin").Single());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(secret, Has.Length.EqualTo(48), "The secret should be long enough not to be guessed.");
            Assert.That(stored, Does.Not.Contain(secret), "The stored list must not give away a usable secret.");
        }
    }
}
