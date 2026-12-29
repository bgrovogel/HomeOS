namespace HomeOS.Api;

/// <summary>One entity as the browser sees it.</summary>
/// <param name="Id">An opaque identifier that survives renames; the Home Assistant identifier stays on the server.</param>
/// <param name="Name">The friendly name.</param>
/// <param name="Value">The formatted state.</param>
/// <param name="Group">The display group.</param>
/// <param name="Camera">Whether this is a camera.</param>
/// <param name="Native">Whether the camera supports native streaming.</param>
internal sealed record DeviceEntity(string Id, string Name, string Value, string Group, bool Camera, bool Native);
