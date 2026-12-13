namespace HomeOS.Api;

internal sealed record FeedLink(Guid Household, Guid Id, string Provider, string Owner, string ProtectedUrl);
