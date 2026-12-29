using HomeOS.Core;

namespace HomeOS.Tests;

[TestFixture]
public sealed class EntitySummaryTests
{
    // Synthetic states. The expected list is the legacy summarize() output for the same input,
    // except the household-specific printer rule, which the standards forbid shipping.
    private static readonly EntityState[] Fixture =
    [
        new("light.porch", "on", new(FriendlyName: "Porch light")),
        new("sensor.outdoor_temperature", "71.5", new(FriendlyName: "Outdoor temperature", UnitOfMeasurement: "°F")),
        new("weather.forecast_home", "partlycloudy", new(FriendlyName: "Forecast", Temperature: "72.5", TemperatureUnit: "°F")),
        new("weather.station", "sunny", new(FriendlyName: "Station", Temperature: "68")),
        new("weather.quiet", "clear-night", new(FriendlyName: "Quiet sky", UnitOfMeasurement: "mph")),
        new("camera.front_door", "idle", new(FriendlyName: "Front door", SupportedFeatures: 3)),
        new("camera.garage", "unavailable", new(FriendlyName: "Garage", SupportedFeatures: 1)),
        new("camera.yard", "idle", new(FriendlyName: "Yard")),
        new("sensor.sun_next_dawn", "2028-02-29T12:00:00+00:00", new(FriendlyName: "Next dawn")),
        new("binary_sensor.backup_failed", "off", new(FriendlyName: "Backup failed")),
        new("sensor.brother_mfc_l2820_toner", "80", new(FriendlyName: "Printer toner", UnitOfMeasurement: "%")),
        new("person.alex", "home", new(FriendlyName: "Alex")),
        new("automation.night", "on", new(FriendlyName: "Night")),
        new("lock.front", "locked", new()),
        new("switch.fan_power", "off", new(FriendlyName: "")),
        new("media_player.living_room", "playing", new(FriendlyName: "Living room")),
        new("remote.television", "on", new(FriendlyName: "Television")),
        new("device_tracker.phone", "home", new(FriendlyName: "Phone")),
        new("vacuum.robot", "docked", new(FriendlyName: "Robot")),
        new("cover.garage_door", "closed", new(FriendlyName: "Garage door")),
        new("climate.hallway", "heat", new(FriendlyName: "Hallway")),
        new("fan.bedroom", "off", new(FriendlyName: "Bedroom fan")),
        new("humidifier.nursery", "on", new(FriendlyName: "Nursery")),
        new("number.speaker_volume", "30", new(FriendlyName: "Speaker volume", UnitOfMeasurement: "%")),
        new("select.dryer_mode", "auto", new(FriendlyName: "Dryer mode")),
        new("sensor.blank_unit", "5", new(FriendlyName: "Blank unit", UnitOfMeasurement: "")),
        new("binary_sensor.window", "unavailable", new(FriendlyName: "Window")),
        new("light.attic", "off", new(FriendlyName: "attic")),
    ];

    internal static readonly EntitySummary[] Expected =
    [
        new("Front door", "idle", "Cameras", "camera.front_door", Native: true),
        new("Garage", "unavailable", "Cameras", "camera.garage"),
        new("Yard", "idle", "Cameras", "camera.yard"),
        new("Robot", "docked", "Cleaning", "vacuum.robot"),
        new("Bedroom fan", "off", "Climate", "fan.bedroom"),
        new("Hallway", "heat", "Climate", "climate.hallway"),
        new("Nursery", "on", "Climate", "humidifier.nursery"),
        new("Garage door", "closed", "Covers", "cover.garage_door"),
        new("attic", "off", "Lights", "light.attic"),
        new("Porch light", "on", "Lights", "light.porch"),
        new("lock.front", "locked", "Locks", "lock.front"),
        new("Living room", "playing", "Media", "media_player.living_room"),
        new("Television", "on", "Media", "remote.television"),
        new("Phone", "home", "Network", "device_tracker.phone"),
        new("Blank unit", "5", "Sensors", "sensor.blank_unit"),
        new("Outdoor temperature", "71.5 °F", "Sensors", "sensor.outdoor_temperature"),
        new("Printer toner", "80 %", "Sensors", "sensor.brother_mfc_l2820_toner"),
        new("Window", "unavailable", "Sensors", "binary_sensor.window"),
        new("Dryer mode", "auto", "Settings", "select.dryer_mode"),
        new("Speaker volume", "30 %", "Settings", "number.speaker_volume"),
        new("switch.fan_power", "off", "Switches", "switch.fan_power"),
        new("Backup failed", "off", "System", "binary_sensor.backup_failed"),
        new("Next dawn", "2028-02-29T12:00:00+00:00", "System", "sensor.sun_next_dawn"),
        new("Forecast", "partlycloudy · 72.5°F", "Weather", "weather.forecast_home"),
        new("Quiet sky", "clear-night mph", "Weather", "weather.quiet"),
        new("Station", "sunny · 68", "Weather", "weather.station"),
    ];

    [Test]
    public void MatchesTheLegacyDashboardSummary()
    {
        // Arrange
        EntityState[] states = [.. Fixture.Reverse()];

        // Act
        IReadOnlyList<EntitySummary> summary = EntitySummaries.Summarize(states);

        // Assert
        Assert.That(summary, Is.EqualTo(Expected),
            "Groups, names, values, camera flags and order should match the legacy summarize() output.");
    }

    [TestCase("light.sun_room", "Lights")]
    [TestCase("switch.backup_pump", "Switches")]
    [TestCase("sensor.sunroom_temperature", "Sensors")]
    [TestCase("binary_sensor.sun_up", "System")]
    [TestCase("sensor.backup_state", "System")]
    [TestCase("sensor.garage_sun_shade", "Sensors")]
    [TestCase("climate.sensor_sun_x", "Climate")]
    public void OnlySunAndBackupSensorsMoveToSystem(string entity, string group)
    {
        // Arrange
        EntityState[] states = [new(entity, "on", new())];

        // Act
        IReadOnlyList<EntitySummary> summary = EntitySummaries.Summarize(states);

        // Assert
        Assert.That(summary.Single().Group, Is.EqualTo(group),
            "Only sensor and binary_sensor entities named sun_ or backup_ belong to System.");
    }

    [TestCase(2, true)]
    [TestCase(6, true)]
    [TestCase(4, false)]
    [TestCase(0, false)]
    public void CamerasReportNativeStreamingFromTheFeatureMask(long features, bool native)
    {
        // Arrange
        EntityState[] states = [new("camera.porch", "idle", new(SupportedFeatures: features))];

        // Act
        EntitySummary camera = EntitySummaries.Summarize(states).Single();

        // Assert
        Assert.That(camera, Is.EqualTo(new EntitySummary("Unnamed camera", "idle", "Cameras", "camera.porch", native)),
            "Native streaming follows the stream feature bit (2).");
    }

    [Test]
    public void ACameraWithoutANameDoesNotShowItsIdentifier()
    {
        // Arrange
        EntityState[] states = [new("camera.nursery", "idle", new())];

        // Act
        EntitySummary camera = EntitySummaries.Summarize(states).Single();

        // Assert
        Assert.That(camera.Name, Is.EqualTo("Unnamed camera"), "The name is shown in the browser, so it cannot be the camera's identifier.");
    }

    [Test]
    public void NonCameraEntitiesIgnoreTheFeatureMask()
    {
        // Arrange
        EntityState[] states = [new("light.desk", "on", new(SupportedFeatures: 2))];

        // Act
        EntitySummary light = EntitySummaries.Summarize(states).Single();

        // Assert
        Assert.That(light, Is.EqualTo(new EntitySummary("light.desk", "on", "Lights", "light.desk")),
            "Only cameras carry a camera identifier and streaming flag.");
    }

    [TestCase("", "sunny · 20")]
    [TestCase("°C", "sunny · 20°C")]
    public void WeatherShowsTemperatureInsteadOfUnit(string temperatureUnit, string value)
    {
        // Arrange
        EntityState[] states = [new("weather.home", "sunny", new(UnitOfMeasurement: "km", Temperature: "20", TemperatureUnit: temperatureUnit))];

        // Act
        EntitySummary weather = EntitySummaries.Summarize(states).Single();

        // Assert
        Assert.That(weather.Value, Is.EqualTo(value), "A weather temperature replaces the unit suffix.");
    }

    [Test]
    public void TemperatureOnlyAppliesToWeather()
    {
        // Arrange
        EntityState[] states = [new("sensor.attic", "18", new(UnitOfMeasurement: "°C", Temperature: "99"))];

        // Act
        EntitySummary sensor = EntitySummaries.Summarize(states).Single();

        // Assert
        Assert.That(sensor.Value, Is.EqualTo("18 °C"), "A non-weather entity uses its unit of measurement.");
    }

    [Test]
    public void EmptyStateListGivesNoSummaries()
    {
        // Act
        IReadOnlyList<EntitySummary> summary = EntitySummaries.Summarize([]);

        // Assert
        Assert.That(summary, Is.Empty, "No states should produce no summaries.");
    }
}
