namespace HomeOS.Api;

/// <summary>Redeems a locally provisioned one-time camera viewer code.</summary>
/// <param name="Code">The private code supplied by the operator at startup.</param>
/// <param name="Proof">Origin-private credential required for camera access.</param>
/// <param name="Trusted">Persist camera access for this browser profile until revoked.</param>
internal sealed record CameraPilotPairRequest(string? Code, string? Proof, bool Trusted = false);
