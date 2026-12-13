using HomeOS.Core;

namespace HomeOS.Api;

internal sealed record FeedSnapshot(bool Stale, IReadOnlyList<ImportedEvent> Events);
