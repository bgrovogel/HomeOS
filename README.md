# HomeOS · Providence

[Contributor and coding-agent instructions](AGENTS.md)

[Migration tracker](MIGRATION.md) — existing feature parity comes before new features.

[Feature backlog and priorities](BACKLOG.md) · [Project decisions and references](docs/README.md)

Open Providence.html in a WebGL-capable browser with three.min.js in the same folder. No server or internet connection is required. Home.html provides the lightweight fallback.

Drag to orbit, scroll to zoom or use the touch buttons. Select a room to fly in. Tour cycles through eight viewpoints. Use Overview to return. All switches, temperatures and scenes are simulations. Camera feeds are disconnected.

The cutaway uses the mirrored sketch for relative placement. The survey takes precedence for the property and exterior. Wall heights, doors, furniture and finishes are illustrative. Do not use this model for installation dimensions.

## Photo notes

Start in the family room. Take one level, landscape 1x photo from each corner, then a reverse view from the kitchen island and a view from the patio door. Include floor and ceiling edges. Record island length and ceiling height with units. Keep raw photos, plans and device credentials outside Git.

Uses Three.js r160 under the MIT license. See THREE-LICENSE.txt.

## Guided interior views

Choose Walk for an eye-level perspective. Use the arrows beside the viewpoint name or the keyboard arrow keys to move between five stops. Drag to look around, use plus and minus to zoom, and press Escape or Overview to leave. Evening activates warm simulated lights. The interior shell is designed for the open living area only.

## Household dashboard

Use Node 22 or newer. On a new checkout run npm ci --ignore-scripts. Run Start-HomeOS.cmd. It starts an existing powered-off or saved HomeOS-HA VM if available, launches the dashboard if needed and opens your browser. Leave the server running. Start-HomeOS.cmd opens the browser with this launch's access code, which the server writes to private/launch-token and renews each time it starts. The server deletes that file when it stops, and Start-HomeOS.cmd deletes any file a crash left behind before it starts the server. The browser keeps the code in an HttpOnly cookie, and web pages, other browser profiles and programs that open http://127.0.0.1:4177/ without it get a 403 page. The code is not a password: it is in the launch address and the launcher's command line while the server runs, and any program that can read the private folder or run as your Windows account can read it too. Windows ignores the file mode, so the private folder's permissions decide who can read it (tracked as OPS-04b in the backlog). After restarting the server, or to use another browser profile, run Start-HomeOS.cmd again. Use Ctrl+C in the server window to stop it. The address only accepts local connections. There is no account authentication or automatic startup. Keep this service off the network.

Add names under Family members. Names organize the shared calendar and do not restrict access. Local events stay here. In Connections choose the owner and paste an ICS feed URL. Google secret iCal URLs, Apple public webcal links and Outlook published ICS links are intended for one-way sync. Anyone with a published link may read your events. Prefer a separate family calendar. Refresh runs every ten minutes and covers event start dates from the past week through the next 92 days. Multi-day entries appear on their start date. Do not commit subscription links.

Add a recipe with one ingredient per line. Select a date, expand the recipe and choose Plan dinner. Add ingredients skips identical lines and reopens purchased items. Data is stored under private/house.json with one previous revision. Back up that folder separately. private/connections.json contains plaintext calendar URLs and any manually supplied tokens. Windows protects linked Home Assistant refresh tokens with current-user DPAPI. Protect access to this Windows account and do not share that file.

For the Angular pilot, see [Connect Home Assistant in Settings](docs/guides/CONNECT-HOME-ASSISTANT.md).

## Home Assistant OS on Windows

Follow https://www.home-assistant.io/installation/windows/ for the current VirtualBox instructions. Download VirtualBox and the official Home Assistant OS VDI from that guide. Extract the VDI. Create a Linux 64-bit VM with 2 CPUs and 4 GB memory, enable EFI and attach the extracted disk as an existing disk. Select Bridged Adapter and the active Ethernet interface. Boot and visit http://homeassistant.local:8123 or use the VM address on port 8123. Create an owner account and add devices under Settings > Devices & services. The PC and VM need to stay awake.

### Installed VM and account linking

The local HomeOS-HA guest uses EFI, 4 GB RAM, a 64 GB dynamic disk and bridged Wi-Fi. One vCPU and VMSVGA allowed this host to get past an EFI hang. Keep the host awake and signed in. No public port forwarding is required. Use Home Assistant's system shutdown before turning off the host.

Complete Home Assistant onboarding, then visit http://127.0.0.1:4177/#smart on this PC and choose Link account. Prefer a dedicated non-admin account. Sign in on the Home Assistant page. HomeOS reads supported states every 30 seconds. This does not provide a restricted-scope credential. Disconnect locally and revoke the session in the Home Assistant security profile when retiring it.

The private/ha-url.json file holds the VM origin as a quoted JSON string. If its IP changes, verify the address in the VM console before changing the file and restarting the dashboard. Prefer an address reservation and HTTPS. The current local HTTP connection is unencrypted. To avoid credential mixups, link again after an address change.

Run node ha-auth.test.mjs on Windows to exercise credential protection and callback replay handling without a real account.

## Unified dashboard

Open http://127.0.0.1:4177/#smart. Household, Cameras, 3D house and Settings share one navigation bar. Smart home displays live states. The house is still a simulation. Camera entities appear after the next state refresh. Snapshot tiles refresh every 15 seconds while visible. Live view requests the Home Assistant multipart camera proxy. Individual entities may support snapshots only. Close the dialog to release the stream. HomeOS does not record or cache video. Anyone with access to the local dashboard can view connected cameras. Keep the service on loopback.

## Personalizing a screen

Open the overview at http://127.0.0.1:4177/#smart and select Customize. Drag a tile onto another tile or use its arrows. Wide spans the grid. Hide removes a tile from this view. The buttons in the editor restore hidden tiles or add individual camera shortcuts to the overview. Done returns to normal controls. Reset view affects only this view. Expand Reorder navigation to move menu entries or restore their original order.

Overview, Household, Devices, Cameras and Settings have independent tile layouts. In 3D house the side panel groups can be reordered or hidden. The model remains simulated. On Devices, star a state to show it in Overview favorites. Open Cameras for snapshots and the live viewer. Hidden tiles are a layout preference and provide no access control.

Preferences and favorites are saved in browser local storage under homeos.layouts.v2. Use the same browser profile and URL to keep the layout. Clearing site data removes preferences. Household records are saved separately on the server. The service remains loopback-only.

## Viewing cameras and using Ask HomeOS

Tap a camera to open it live, or use Watch here for up to two in-place streams. Starting a third replaces the oldest. Preview tiles use snapshots. Native feeds use HLS and may take several seconds to start. Other feeds use a lower-rate multipart image stream.

On Windows with the English desktop speech recognizer, select Ask HomeOS and Speak. Grant permission in your own browser, then tap Stop after one sentence. This sends at most 12 seconds of audio to the local server. Audio is processed in memory without a cloud transcription service. The command box also accepts typing. Check transcribed groceries before pressing Run. Calendar additions and edits require review, and published calendars remain read-only.

Timers run in the current browser. Keep HomeOS open, allow audio, and keep the PC awake. After reloading the page, click Ask HomeOS to enable audio again. Timers do not wake a sleeping PC.

## Seven-day meal planning

Household shows seven dinner slots beginning on the selected date. Pick a saved recipe or enter your own meal. Review shopping list collects matching recipe ingredients. Identical lines appear once with a usage count. Quantities are not combined. Uncheck pantry items before adding the selection. Paste a grocery list accepts one item per line. Undo and Redo cover up to 20 grocery changes within the open tab and reset when the list changes elsewhere.

## Family profiles

Use the profile button in the top bar to select Family or add a member. Family keeps the original shared layout. Each member has a separate layout, menu order, favorites and last-selected profile in this browser. Names and accent colors are shared on the local server. The selected calendar view includes shared events. Shopping, meal plans, timers on this browser and connected devices remain shared. Profiles provide personalization only and do not enforce permissions.

## No-code design standard

Use Customize and the Style button on a tile. Set width, automatic or fixed height, corner radius, padding and color. Narrow layouts constrain column spans. The 3D control rail is one column. Reset one tile with Restore default. Display size and tile spacing apply to the current profile across views on this browser. Profile photos are local square JPEG thumbnails. The Family view is permanent. Removing a personal profile moves its events, feed assignments and chores to Family. Site data and local backup files may retain older preferences and records.

For every new feature, use a stable tile identifier, register a readable name, apply the common layout editor and preserve preferences across updates. Include touch controls for moving, sizing, styling, hiding and restoring tiles. Keep user-created content editable with a clear removal or undo path. Document fixed constraints. Test mobile width, profile isolation and reload persistence with disposable data. Keep sensitive household data out of Git.

## Chores and rewards

In Household, pick a calendar date and add a one-time, daily or weekly chore. Assign it to a member or Family. Complete it on or after its date by selecting that date. Use All chores & schedules to edit or remove entries. Changing a schedule does not erase earned points. In Rewards choose a member, create an editable reward and redeem it against their balance. Undo in Points history also works for removed schedules. These are shared household controls without parent-only restrictions. Customize the two panels and the overview progress tile separately.

## Family calendar

Open Household and select New event to add a local appointment. Set a person, date, optional same-day times, location and notes. Daily, weekday, weekly and monthly repeats can have an inclusive end date. Monthly repeats skip months without the chosen day.

Choose a day, week or month view and a Sunday or Monday start. Each browser remembers those choices by profile. The overview also shows today's recurring appointments.

Editing one occurrence creates an independent event. Later series changes or deletion leave that event alone. Removing one occurrence skips only that date. Use the calendar editor to move recurring events or appointments with end times. Imported subscriptions remain read-only.

Run node calendar.test.mjs from the repository root with dependencies installed, Chrome on Windows and port 4199 available. The test uses a temporary data directory.

## Dinner planning

In Household, add recipes with one ingredient per line. Set the original serving count (older recipes default to four). Optional photos are stored as small JPEG thumbnails in household data. Search by name or ingredient and star favorites.

Tap a date under Seven dinners. Choose a saved recipe or use Suggest dinner, which prefers dishes absent from the displayed week and then favorites. Change the serving count and check the preview. Scaling recognizes leading quantities separated from units by a space, including decimals and common fractions. Check ranges, packaged items and seasonings manually.

Select Add ingredients to groceries when saving or review the whole week later. Identical lines are listed once, so check quantities for repeated meals. Changing a dinner does not remove existing groceries.

Run node meals.test.mjs with the same setup as the calendar test.

## Regression checks

Use Node 22.22 or later in the Node 22 series and installed Chrome. Run npm ci --ignore-scripts on a fresh checkout, then npm test. GitHub Actions runs this on pull requests that change the legacy dashboard or tool scripts, and on manual runs. Do not use live household accounts as test fixtures.

- npm run lint checks JavaScript modules and standalone browser scripts with ESLint. Inline HTML scripts are outside the lint scope.
- npm run test:unit covers calendar feed parsing and mocked Home Assistant authentication.
- npm run test:mutation makes isolated copies of the calendar parser and expects every targeted change to fail an assertion. Extend the mutation list as behavior changes.
- npm run test:e2e runs the calendar and meal workflows sequentially using a temporary household on port 4199.

For each bug fix, add a test reproducing the failure. For new features include relevant unit and browser coverage. Run the full suite before committing. These checks do not exercise real provider credentials or physical devices.
 
## Architecture and migration

See [engineering standards and preview setup](ENGINEERING.md) for the .NET and Angular pilot. The existing dashboard remains the default.

## Build and view the Angular UI

Run these from the repository root after `npm ci --prefix web --ignore-scripts`. They work in PowerShell, cmd.exe and bash.

- `npm run web:build` builds the Angular client into `web/dist/browser`.
- `npm run web:preview` serves that build on http://127.0.0.1:5188. Set `HOMEOS_WEB_PORT` to use another port, for example `$env:HOMEOS_WEB_PORT = 5488` in PowerShell. Start the preview API as described in [ENGINEERING.md](ENGINEERING.md#verify-on-windows) so `/api` requests are answered.
- `npm run web:start` (or `npm run ui:rebuild`) builds the UI, then starts the preview API and the web preview together. `npm run app:start` starts both without rebuilding. Both use `.dotnet/dotnet.exe` or `.dotnet/dotnet` in the repository root when present, otherwise `dotnet` on PATH, and follow `HOMEOS_API_PORT` and `HOMEOS_WEB_PORT` (defaults 5187 and 5188), so the web preview always proxies to the API it started. When the web port is not 5188, the web origin is added to `HomeOS:AllowedOrigins` so writes from the page are accepted. If either port is already in use, nothing starts, the busy port is named, and the program holding it is left alone. When both answer, it prints `HomeOS is ready at http://127.0.0.1:<web port>`. Ctrl+C stops both.
- `npm run pilot:install -- -Destination <new folder>`, `npm run pilot:start -- -InstallPath <folder>`, `npm run pilot:diagnostics -- -InstallPath <folder>` and `npm run pilot:stop -- -InstallPath <folder>` run the [pilot helpers](ENGINEERING.md#pilot-install-start-and-diagnostics). Put the helper's arguments after `--`. They need PowerShell 7 (`pwsh`).

See [HomeOS standards and architecture decision](STANDARDS.md).

[Hosting profiles and pilot configuration](ENGINEERING.md#hosting-profiles)
