namespace HomeOS.Api;

/// <summary>The HTTP handler used for every Home Assistant request.</summary>
internal sealed record HomeAssistantTransport(HttpMessageHandler Handler);
