using System.Net;
using System.Text;

namespace HomeOS.Api;

/// <summary>A synthetic Home Assistant used by the Development preview so it never contacts a real server.</summary>
internal sealed class SampleHomeAssistant : HttpMessageHandler
{
    internal const string Origin = "http://homeassistant.test:8123";

    private const string Grant = """{"access_token":"sample-access","token_type":"Bearer","expires_in":1800,"refresh_token":"sample-refresh"}""";

    private const string States = """
        [
          {"entity_id":"camera.front_porch","state":"idle","attributes":{"friendly_name":"Front porch","supported_features":2}},
          {"entity_id":"camera.backyard","state":"unavailable","attributes":{"friendly_name":"Backyard","supported_features":0}},
          {"entity_id":"light.kitchen","state":"on","attributes":{"friendly_name":"Kitchen lights"}},
          {"entity_id":"light.living_room","state":"off","attributes":{"friendly_name":"Living room lamp"}},
          {"entity_id":"light.hallway","state":"unavailable","attributes":{"friendly_name":"Hallway"}},
          {"entity_id":"switch.coffee_maker","state":"off","attributes":{"friendly_name":"Coffee maker"}},
          {"entity_id":"fan.bedroom","state":"on","attributes":{"friendly_name":"Bedroom fan"}},
          {"entity_id":"climate.thermostat","state":"heat","attributes":{"friendly_name":"Thermostat"}},
          {"entity_id":"media_player.living_room_tv","state":"paused","attributes":{"friendly_name":"Living room TV"}},
          {"entity_id":"sensor.living_room_temperature","state":"70.2","attributes":{"friendly_name":"Living room temperature","unit_of_measurement":"°F"}},
          {"entity_id":"sensor.outdoor_humidity","state":"48","attributes":{"friendly_name":"Outdoor humidity","unit_of_measurement":"%"}},
          {"entity_id":"sensor.garage_power","state":"unavailable","attributes":{"friendly_name":"Garage power"}},
          {"entity_id":"binary_sensor.front_door","state":"off","attributes":{"friendly_name":"Front door"}},
          {"entity_id":"sensor.sun_next_dawn","state":"2026-12-14T12:52:00+00:00","attributes":{"friendly_name":"Next dawn"}},
          {"entity_id":"weather.home","state":"cloudy","attributes":{"friendly_name":"Home forecast","temperature":41,"temperature_unit":"°F"}},
          {"entity_id":"device_tracker.sample_phone","state":"home","attributes":{"friendly_name":"Sample phone"}},
          {"entity_id":"vacuum.downstairs","state":"docked","attributes":{"friendly_name":"Downstairs vacuum"}},
          {"entity_id":"select.thermostat_mode","state":"eco","attributes":{"friendly_name":"Thermostat mode"}}
        ]
        """;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        string path = request.RequestUri!.AbsolutePath;
        if (request.Method == HttpMethod.Post && path == "/auth/revoke")
            return new HttpResponseMessage(HttpStatusCode.OK);
        if (request.Method == HttpMethod.Post && path == "/auth/token")
        {
            string form = await request.Content!.ReadAsStringAsync(cancellationToken);
            bool accepted = form.Contains("code=sample-code", StringComparison.Ordinal) || form.Contains("grant_type=refresh_token", StringComparison.Ordinal);
            return accepted ? Json(Grant) : new HttpResponseMessage(HttpStatusCode.BadRequest);
        }
        if (request.Method == HttpMethod.Get && path == "/api/states")
            return request.Headers.Authorization?.Parameter == "sample-offline" ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable) : Json(States);
        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    private static HttpResponseMessage Json(string body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}
