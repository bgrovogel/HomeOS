namespace HomeOS.Api.Contracts;

internal sealed record CommandReply(
    string Kind,
    string? Message = null,
    int? Seconds = null,
    string? Name = null,
    string[]? Items = null,
    string? Action = null,
    string? Id = null,
    string? Tag = null,
    AppointmentDraft? Draft = null);
