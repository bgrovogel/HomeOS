namespace HomeOS.Api;

internal sealed record SubscriptionLink(Guid Id, string Provider, string Owner, string ProtectedUrl, FeedCache Cache);
