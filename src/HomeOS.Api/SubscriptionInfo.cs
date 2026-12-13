namespace HomeOS.Api;

internal sealed record SubscriptionInfo(Guid Id, string Provider, string Owner, bool Stale);
