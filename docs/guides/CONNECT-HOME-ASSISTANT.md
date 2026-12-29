# Connect Home Assistant to the Angular pilot

Open the Local pilot and select **Settings → Connect Home Assistant**. In Development, try the sample data. The Local pilot keeps its connections in its own database.

1. Identify the address you use to open Home Assistant. Use its scheme, host, and port. Remove any page path such as `/config/dashboard`.
2. For a Home Assistant server configured in the pilot, choose **Link account**. If Settings offers **Sign in with a Home Assistant address**, you can enter the HTTPS address there. Approve the sign-in on Home Assistant. If neither option applies, set `HomeOS__HomeAssistant__Url` to your server address and restart HomeOS, or turn on manual tokens as described below.
3. Settings and Devices show whether HomeOS linked a Home Assistant account or saved a manual token. The sync status shows when data last updated or if the refresh failed. Open **Devices** to see the current summaries, or use **Manage connection** to return to Settings.

## Manual token

Pasting a token is off by default, because the token carries all of that user's rights. To allow it, set `HomeOS__HomeAssistant__AllowManualToken=true` on the HomeOS server and restart. A link saved earlier keeps working without it.

Use a dedicated Home Assistant account with the least access it needs. In Home Assistant, open **Profile → Security → Long-lived access tokens**, create a token for HomeOS, and paste it under **Manual token** in Settings. Use HTTPS for Home Assistant on another computer. If your trusted local installation requires HTTP, select **Allow unencrypted HTTP on my trusted network** before connecting. This sends the token without transport encryption. The confirmation applies when you save a new or replacement manual link. Keep the token out of chat, screenshots, and Git.

## Disconnect

Select **Disconnect** beside the saved connection status to remove the local link. For an account link, HomeOS also asks Home Assistant to revoke that session. If the server was unavailable or you used a manual token, open **Profile → Security** in Home Assistant to revoke the session or remove the long-lived token. [Home Assistant token revocation](https://contributors.home-assistant.io/core/internals/auth-api/#revoke-a-token)

## Troubleshooting

- If sign-in fails immediately, check that the server address opens from the HomeOS computer. Account sign-in to a separate machine requires HTTPS.
- If the link is saved but devices remain stale, check the address, certificate, account access, and Home Assistant availability.
- If the legacy dashboard is already linked, link the Local pilot separately. Its Settings card shows the new connection's health.
- If the device list includes camera entities, viewing their live streams in Angular still depends on the authorized camera gateway.

[Home Assistant authentication and token documentation](https://contributors.home-assistant.io/core/internals/auth-api/#long-lived-access-tokens)
