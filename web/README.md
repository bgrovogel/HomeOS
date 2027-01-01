# Angular dashboard

This project contains the Angular HomeOS preview and communicates with the API through versioned HTTP contracts.

Run the [isolated preview](../ENGINEERING.md) and use [the shared Playwright fixtures](e2e/README.md) for browser tests. Keep device control and secrets on the server.

## Live cameras

On a paired display, open **Cameras** and choose **Watch live**. A tile showing **Behind live** or **Paused** offers **Go live** to skip buffered footage. **Waiting for video** means playback has stopped advancing. If a snapshot replaces the feed, choose **Retry live**. The idle previews refresh independently. A camera that only supports an image stream has its own label.

The browser can play two streams at once. Opening a third replaces the oldest. The live indicator reflects the playback position within the stream. Your camera and Home Assistant may add delay before video reaches HomeOS.

## Home Assistant inventory

Open **Settings → Home Assistant** to see when HomeOS last received an update. Expand **States by category** to see how many readings Home Assistant reported for each group. One physical device can report several states. **Review unavailable** opens Devices with the Unavailable filter on for this visit. **View all states** opens the full list.

If this browser cannot reach HomeOS, **Retry status check** asks HomeOS for its latest result. When Home Assistant stops sending updates, HomeOS labels the last known states and keeps checking automatically.

## Display layout lock

Choose **Lock layout** on Overview or in Settings to prevent accidental edits in this browser. You can still change dashboards and use the widgets. Hold **Hold to edit** for two seconds with a finger, mouse, Space or Enter, then release. Use **Lock now** to finish or **Turn off layout lock** to restore permanent editing. After five idle minutes, hiding the tab or reloading, the layout locks again. All profiles in this browser use the same preference. It stays out of backups and shared layouts. Device pairing controls access to household data.

## Named dashboards

Open **Overview → Manage dashboards**. Enter a name and use **New dashboard**
to start with the defaults or **Copy dashboard** to keep the current arrangement.
Use **Edit widgets → Choose widget → Duplicate widget** to create a second
instance. The editor selects the new copy. Set a heading and icon for it,
then adjust its size under Display settings and move it in Panel order.

Open **Manage dashboards → Layout templates** to try a family, kitchen or
kids’ routine layout. A display with camera support also offers Home watch.
Select a starter to see widget order and sizes. Choose **Create from template**
to open a new dashboard. **Cancel preview** keeps your existing layout.
[Screen and sync behavior](../MIGRATION.md#ui-07-layout-templates-and-preview).

Choose **Undo** next to **Edit widgets** to reverse the last layout edit.
You can step back through 20 edits in the current tab. Switch dashboards or
profiles or reload to clear that history. [Shared screens and recovery](../MIGRATION.md#ui-07-dashboard-undo).

Use **Manage dashboards → Layout profile** to keep separate collections.
**This display** keeps the original dashboards. Select a profile and choose
**Set up sync** to share presentation with other paired displays.
[Sync and conflict recovery](../MIGRATION.md#ui-06-display-and-profile-layouts).

Choose **Manage dashboards → Backup and restore** to save the current
profile's dashboard layouts as a JSON file or review a backup before replacing
the collection. The file includes names and headings. Keep it private.
[What transfers and how to undo](../MIGRATION.md#ui-07-dashboard-backup-and-restore).

Widget preferences stay in the current browser. The Overview feature owns the
[layout collection](src/features/overview/dashboards.ts). Calendar and camera
widgets own their display preferences. Switches and duplicates preserve one
household data source. [Verification and recovery](../MIGRATION.md#ui-05-named-dashboards-and-independent-widget-copies).
