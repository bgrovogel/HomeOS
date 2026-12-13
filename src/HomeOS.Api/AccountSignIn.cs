namespace HomeOS.Api;

/// <summary>Where the dashboard sends the browser to sign in to Home Assistant.</summary>
/// <param name="Location">The Home Assistant authorize address, including the one-time state.</param>
internal sealed record AccountSignIn(string Location);
