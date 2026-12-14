namespace HomeOS.Api;

internal sealed record RewardPanel(long Balance, RewardOffer[] Rewards, HouseholdPointsEntry[] History);
