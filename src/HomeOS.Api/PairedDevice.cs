namespace HomeOS.Api;

/// <summary>A browser approved to use this household's hub. Only a digest of its secret is kept.</summary>
internal sealed record PairedDevice(Guid Id, string Name, string Digest, DateTimeOffset Paired, DateTimeOffset LastSeen);
