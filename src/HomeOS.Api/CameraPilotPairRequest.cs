namespace HomeOS.Api;

/// <summary>Redeems a locally provisioned one-time camera viewer code.</summary>
/// <param name="Code">The private code supplied by the operator at startup.</param>
/// <param name="Proof">Per-tab credential required for camera access.</param>
internal sealed record CameraPilotPairRequest(string? Code, string? Proof);
