using HomeOS.Api;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;

namespace HomeOS.Tests;

[TestFixture]
public sealed class AccessRestartTests
{
    private static readonly string[] Expected = ["Kitchen Pi", "Kitchen Pi"];

    [Test]
    public void DevicesSurviveARestartWithThePersistedKeyRing()
    {
        // Arrange
        string ring = Directory.CreateTempSubdirectory("homeos-access-ring-").FullName;
        HostingProfile profile = new("Local", new Guid("33333333-3333-3333-3333-333333333333"), "", ring);
        try
        {
            string first = Run(store => store.Add("Kitchen Pi"));

            // Act
            Run(store => store.Add("Phone"));
            string?[] names = Run(store => new[] { store.Accept(first)?.Name, store.All()[0].Name });

            // Assert
            Assert.That(names, Is.EqualTo(Expected), "A restart must keep earlier devices paired.");
        }
        finally
        {
            Directory.Delete(ring, true);
        }

        T Run<T>(Func<DeviceStore, T> work)
        {
            ServiceCollection services = new();
            KeyRing.Add(services, ring);
            using ServiceProvider built = services.BuildServiceProvider();
            return work(new DeviceStore(profile, built.GetRequiredService<IDataProtectionProvider>(), TimeProvider.System));
        }
    }
}
