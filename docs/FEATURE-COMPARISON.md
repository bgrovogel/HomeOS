# Legacy to new feature comparison

This matrix lists every legacy HomeOS entry point and feature next to its equivalent in the .NET and Angular application. It is the MIG-18 feature-by-feature comparison. The legacy dashboard stays authoritative until cutover ([MIGRATION.md](../MIGRATION.md)).

Updated December 28, 2026 (America/Chicago). The reference build is main at `9f285dd`. The legacy dashboard files are unchanged since the first version of this matrix. The isolated Windows pilot, run on the earlier `35c29c6`, verified a clean build, startup, diagnostics, shutdown, synthetic calendar staging and offline restore. Rows that still need physical hardware, an owner decision, or a real-household rehearsal remain open.

## How to read the statuses

| Status | Meaning |
| --- | --- |
| Migrated | The owning MIG item is checked in MIGRATION.md and the new code and tests are present on this branch |
| Partial | Some of the behavior exists. The note names the gap |
| Not started | The owning MIG item is open and nothing exists yet |
| Unassigned | No MIG item owns it. It needs a decision from Brandon: migrate or drop |
| Unknown | The evidence available does not settle it. It needs a check |
| Not applicable | No new equivalent is needed. The note says why |

Migrated reflects the tracker and the code, not a fresh parity run. Each row still needs the legacy-versus-new comparison on synthetic fixtures when MIG-18 closes. Rows never use live household data.

## Summary

| Status | Rows |
| --- | ---: |
| Migrated | 29 |
| Partial | 26 |
| Not started | 1 |
| Unassigned | 6 |
| Unknown | 1 |
| Not applicable | 2 |
| Total | 65 |

## Entry points and runtime

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Start HomeOS: starts the HomeOS-HA VirtualBox VM if it is powered off or saved, starts the Node server if port 4177 is silent, opens the browser | `Start-HomeOS.cmd` | `tools/pilot/Start-Pilot.ps1` starts the API and web preview on loopback and waits for health. It does not start a VM or a browser and has no start-after-reboot | MIG-18, OPS-06, MIG-19 | Partial | The production host and startup mechanism are undefined. Retiring this entry point is a MIG-19 step that needs Brandon's approval |
| A2 | Local-only HTTP listener on 127.0.0.1:4177 (`HOMEOS_PORT`). Host and Origin must match, JSON writes need a same-origin Origin | `server.mjs` | Loopback-bound API and web preview with configurable ports and Host/Origin checks. | HOST-01, MIG-18 | Partial | Development, Local and Hybrid refuse to listen beyond loopback, both as configured and as bound (#66). Host checks match. Origin checks are looser: legacy requires Origin on writes, while the new API accepts a write with neither Origin nor Sec-Fetch-Site. Access by other programs on this computer is row A13. LAN rollout requires authenticated HTTPS and station permissions. |
| A3 | Static page routes: `/` Household, `/Providence.html`, `/Home.html`, `/three.min.js`, `shell.js`, `shell.css`, `commands.js`, `mic.js`, `hls.js` | `server.mjs` file map | Angular dashboard routes for the family, calendar, meals, devices, 3D house and settings. | MIG-10 to MIG-13 | Partial | The synthetic camera wall and paired Local wall are Angular routes. Legacy static entry points remain available before cutover. |
| A4 | Whole-document sync: `GET /data`, `POST /data` with a `rev` check (409 when stale), 2 MB limit, previous revision kept in `previous.json` | `server.mjs`, `Household.html` | Per-module REST under `/api/v1` with version tags, SQLite schema 2 and pre-upgrade snapshots | MIG-09a to MIG-09c, MIG-11 to MIG-13 | Partial | Staging converts household names and calendar events only. Other sections are consumed module by module. Live conversion belongs to MIG-19 |
| A5 | `POST /connect` for calendar links: Google, Apple and Outlook ICS, owner, remove, refresh every ten minutes | `server.mjs`, `calendar-feed.mjs` | `/api/v1/calendar/feeds` (GET, POST, DELETE) and Calendar subscriptions in Angular | MIG-08a, MIG-08b | Migrated | Verified with simulated providers only. Live providers are unverified (MIGRATION.md) |
| A6 | `POST /connect` for Home Assistant, `/ha/login`, `/ha/callback` OAuth redirect, `private/ha-url.json` | `server.mjs`, `ha-auth.mjs` | Home Assistant Settings, `/api/v1/devices/account` and the OAuth callback. | MIG-15 | Partial | Settings accepts an HTTPS or same-computer address without host configuration. Sign-in and disconnect are verified against synthetic providers only. |
| A7 | `POST /listen`: up to 480 000 bytes of PCM to Windows System.Speech through `powershell.exe` | `server.mjs`, `listen.ps1`, `mic.js` | On-device browser speech in `web/src/features/assistant/speech.ts`. | MIG-14 | Partial | Typing remains available when on-device speech is unavailable. Test microphone and language pack behavior on a physical Pi. |
| A8 | Camera routes `/camera/snapshot\|stream/<entity>`, `/watch/<entity>` and `/media/...` HLS playlist proxy | `server.mjs`, `live.mjs` | Paired loopback routes serve HLS and snapshots for approved cameras. | MIG-16 | Partial | Two live feeds and periodic thumbnail refresh were verified. |
| A9 | Data files `private/house.json` (+ `previous.json`), `connections.json`, `ha-url.json` | `server.mjs`, README | SQLite pilot database plus Data Protection key ring. `stage-household` and `restore-copy` commands | MIG-09, MIG-19 | Partial | `connections.json` holds plaintext links and tokens and must never be imported (ENGINEERING.md). Conversion of live data is not done and needs approval |
| A10 | Windows DPAPI protection of Home Assistant refresh tokens | `ha-auth.mjs`, `ha-auth.test.mjs` | ASP.NET Data Protection protects the saved Home Assistant credential and the current access token is cached in memory. | MIG-15 | Partial | Transport and manual token policy are decided (#55). A real Home Assistant rehearsal remains. |
| A11 | Home Assistant state summary into groups, refreshed every 30 seconds | `entities.mjs`, `server.mjs` | The Home Assistant monitor groups and formats entities and refreshes every 30 seconds. | MIG-15 | Partial | Verified on a synthetic provider. Browsers get opaque device identifiers, never camera entity IDs. Household verification waits for pilot authorization. |
| A12 | Legacy checks: `npm test` (lint, calendar-feed and ha-auth unit tests, mutation, calendar and meals browser tests on port 4199) | `package.json`, `*.test.mjs`, `mutate.mjs` | NUnit, Vitest, Playwright and Stryker through `Verify.ps1` | MIG-02, QA-01 to QA-04 | Not applicable | Both suites run until legacy is retired (MIG-19) |
| A13 | Per-launch access code: only the browser the launcher opened can use the dashboard | `access.mjs`, `server.mjs`, `Start-HomeOS.cmd` | None. Any program or browser profile on this computer can call the Local API. Only the camera pilot requires pairing | #9 | Unassigned | Legacy has this and the new app does not. Issue #9 tracks it. Decide before cutover |
| A14 | Open screens pick up other screens' changes: re-syncs every 10 seconds while visible | `Household.html` (`sync`) | Calendar reloads every 10 minutes and devices every 10 seconds. Groceries, Meals, Chores, Rewards and overview cards update only when opened or reloaded | None | Unassigned | A wall screen does not show a grocery added on a phone until reload (#135). Decide before cutover |

## Calendar

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Local appointments: person, date, optional same-day times, location, notes | `Household.html` (`saveAppointment`, `editAppointment`) | Calendar editor and `/api/v1/calendar/appointments` (create, read, update, delete) | MIG-07 | Migrated | Stale-version rejection added |
| B2 | Repeats: daily, weekday, weekly, monthly (skips months without the day), inclusive end date, skipped dates | `Household.html` (`repeatsOn`, `eventsFor`) | Core `repeatsOn` and `DailyAgenda` | MIG-03, MIG-04 | Migrated | Legacy parity fixtures and 400-year invariant in tests |
| B3 | Edit one occurrence creates an independent event. Removing one occurrence skips that date | `Household.html` | Occurrence-scoped update and delete in the editor | MIG-07 | Migrated |  |
| B4 | Day, week and month views with Sunday or Monday start, remembered in the browser | `Household.html` (`calendarMode`, `renderCalendar`) | Agenda views with preferences saved in browser storage | MIG-06 | Migrated | The legacy app remembers the choice per profile. Per-profile scoping in the new app is not documented |
| B5 | Owner filters with profile colors | `Household.html`, `shell.js` | Colored profile filters | MIG-06, MIG-11a | Migrated |  |
| B6 | Overview shows today's recurring appointments | `Household.html` | Calendar panel on the overview, which opens on today | MIG-10 | Partial | Opens on today and includes repeats. The day does not advance on a screen left open past midnight, so it keeps showing yesterday. Legacy moves to the new day on its next sync (#136) |
| B7 | Read-only subscriptions with stale warnings and last good snapshot | `Household.html`, `server.mjs`, `calendar-feed.mjs` | Calendar subscriptions, `/api/v1/calendar/feeds` status, offline ICS file import | MIG-08a, MIG-08b | Migrated | Past week to 92 days ahead. Offline recovery of stale feeds is a MIG-18 check still to be run on a candidate build |
| B8 | Weather tile on the overview with a link to the 3D house | `Household.html` | House & weather overview card | MIG-10 | Partial | The new card links to Devices, not to the 3D house. Verified on synthetic weather data only |

## Profiles

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | Add, rename and remove family profiles. Names and accent colors are shared on the server | `shell.js` (`addPerson`, `editPerson`, `updatePerson`) | Profiles screen and `/api/v1/household/profiles` | MIG-11a to MIG-11g | Partial | Stable IDs and Family protection. Legacy lets each person choose an accent color; the new app has no way to set one |
| C2 | Profile photos stored as square JPEG thumbnails | `shell.js` (`picture`, `avatar`) | Photo upload and crop in Angular, `/api/v1/household/profiles/{id}/photo` | MIG-11d, MIG-11e | Migrated |  |
| C3 | Removing a profile moves its events, feed assignments and chores to Family | `shell.js`, `Household.html` | Atomic ownership transfer on rename and remove | MIG-11f | Migrated |  |
| C4 | Who's home? profile switcher with a separate layout, menu order, favorites and last-selected profile per member in this browser | `shell.js` (`profileUI`, `loadProfile`), `homeos.lastProfile` | "This display" has a Switch profile control. Layouts are per browser and per screen, not per profile | None | Unassigned | Backlog item UI-06 covers layouts by screen and profile, but no MIG item does. Decide whether cutover waits for it |

## Chores and rewards

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Chore schedule by date and profile with one-time, daily and weekly chores. Complete on or after the date | `Household.html` (`dueChore`, `presentJobs`) | Chores screen, `/api/v1/household/chores/agenda` and `/{id}/complete` | MIG-11h to MIG-11k | Migrated | Duplicate completion protection |
| D2 | Add, edit and remove chores. Earned points are kept | `Household.html` (`editJob`, `saveJob`) | Chore library, `/api/v1/household/chores` | MIG-11l, MIG-11m | Migrated |  |
| D3 | Rewards catalog, redeem against a member's balance | `Household.html` | Rewards screen, `/api/v1/household/rewards` | MIG-11o, MIG-11p | Migrated | Concurrent redemption protection |
| D4 | Points history undo and refund of the price paid | `Household.html` (`undoPoints`) | `DELETE /api/v1/household/rewards/history/{id}`, chore completion undo | MIG-11n, MIG-11o | Migrated |  |
| D5 | Overview progress tile for chores and points | `Household.html` | Chores today and Reward points overview cards | MIG-11q | Migrated |  |

## Groceries and meals

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Shared grocery list: add, edit, hide, clear checked, reopen purchased | `Household.html` (`drawList`, `add`, `change`) | Groceries screen, `/api/v1/household/groceries` | MIG-12 | Migrated | Stale-screen rejection and duplicate-name checks |
| E2 | Paste a grocery list, undo and redo (20 steps in the open tab) | `Household.html` (`historyStep`) | Bulk paste, undo and redo in Angular | MIG-12 | Migrated |  |
| E3 | Recipes: one ingredient per line, serving count, JPEG photos, search by name or ingredient, favorites | `Household.html` (`saveMeal`, `drawBook`) | Meals screen and `/api/v1/household/cookbook` | MIG-13 | Migrated | 1.8 MB cookbook limit, case-insensitive unique names |
| E4 | Seven dinner slots, plan a dinner, Suggest dinner (prefers an unplanned favorite) | `Household.html` (`renderMeals`, `plannedRecipe`) | Dinner planning and `/cookbook/suggestions` | MIG-13 | Migrated | Tonight's dinner overview card |
| E5 | Serving scaling with decimals and common fractions | `Household.html` (`scaledLines`, `previewDish`) | `/cookbook/scale` | MIG-13 | Migrated | Non-ASCII digits stay unscaled text |
| E6 | Shopping review for the week: identical lines once with a usage count, pantry items unchecked | `Household.html` (`showAmounts`) | `/cookbook/shopping` | MIG-13 | Migrated |  |
| E7 | Add a grocery directly from the overview | `Household.html` (`fastAdd`) | Quick add opens the Groceries screen. The overview has no entry field | None | Unassigned | Decide whether the extra step is acceptable |

## Layout and display

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Customize: reorder tiles by drag or arrows, wide span, hide and restore, reset a view | `shell.js` (`layout`, `setupGrid`, `move`) | Panel order, per-panel visibility and reset on each screen | MIG-10a, MIG-10d | Migrated | Keyboard and touch ordering. No drag-and-drop |
| F2 | Tile style editor: width, automatic or fixed height, corner radius, padding, color, Restore default | `shell.js` (`styleTile`, `draftStyle`, `setStyle`) | Per-panel compact or full width only | UI-02, UI-03 | Partial | Height, radius, padding and color are not migrated. UI-02 covers height, UI-03 the rest |
| F3 | Navigation order editable and resettable | `shell.js` (`navigation`) | Navigation reorder and reset per screen | MIG-10f | Migrated |  |
| F4 | Display size and tile spacing | `shell.js` (`applyScale`) | Display scale and panel spacing | MIG-10e | Migrated | Per browser, not per profile |
| F5 | Independent layouts for Overview, Household, Devices, Cameras and Settings | `shell.js` | Per-screen overview and navigation preferences, plus independent tile order and width on the Local camera wall. | MIG-10 | Partial | Devices and the camera wall have dedicated routes. Other legacy layout options remain to be compared. |
| F6 | Preferences stored in browser local storage under `homeos.layouts.v2` | `shell.js` | New keys `homeos.preview.<key>.v1`. Old layouts are not imported | None | Unassigned | MIG-19 does not cover this. ENGINEERING.md says browser-local settings are not imported. Whether users start from defaults at cutover needs a decision |
| F7 | Unified shell navigation and frame embedding limited to the same origin | `shell.js`, `server.mjs` CSP | Dashboard navigation and `frame-ancestors 'self'` policy | MIG-10, QA-01 | Migrated |  |

## Smart home and cameras

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | Link a Home Assistant account (prefer a non-admin user) | `shell.js` Settings, `ha-auth.mjs` | Account linking and manual token fallback under Settings. | MIG-15 | Partial | Account sign-in is the default. Pasting a token is off unless the server allows it (#55). A real Home Assistant connection is still to be verified. |
| G2 | Device states grouped by category with refresh every 30 seconds | `Household.html` (`drawDevices`), `entities.mjs` | Grouped and searchable device states, refreshed every 30 seconds by the server. | MIG-15 | Partial | Provider and browser fixtures verify the summary. A real Home Assistant connection is still to be verified in an approved pilot. |
| G3 | Star a state as a favorite and show it in Overview favorites | `shell.js` (`toggleStar`, `starKey`) | Device stars, favorites filter, and the Overview Device favorites card. | MIG-15 | Partial | Stars follow an opaque device identifier and survive renames. Legacy dashboard stars are not imported (see F6). MIG-15 is still open |
| G4 | Sync failed and stale device data warnings | `server.mjs` | Disconnected, connecting, updated and stale states in device views. | MIG-15 | Partial | Synthetic tests exercise errors and retained state. Real outage and recovery need an approved HA test. |
| G5 | Camera snapshot tiles refresh every 15 seconds while visible | `shell.js` (`renderCameras`) | The paired Local wall shows an initial thumbnail and refreshes it every 15 seconds while the browser tab is visible and a tile is idle. | MIG-16 | Migrated | Requests stop on navigation and while watching a tile. |
| G6 | Live viewer: HLS for native streams, multipart image stream otherwise. Close releases the stream | `shell.js` (`openCam`, `stopVideo`), `live.mjs` | The Local pilot plays protected HLS and continuous images with snapshot fallback, retry and stream teardown. | MIG-16 | Migrated | The browser and the upstream image reader release their stream on close. Both modes share the two-stream limit. |
| G7 | Watch here: up to two inline streams, a third replaces the oldest | `shell.js` (`stopWall`, `addWallControl`) | Two inline streams with independent controls. Opening a third closes the oldest and leaves the other playing. | MIG-16 | Migrated | Moving or resizing a tile keeps it open. The server retains its two-stream admission limit. |
| G8 | Camera shortcuts added to the overview | `shell.js` | Overview Cameras widget | MIG-16 | Migrated | Pin approved cameras, set panel position and width, and open the selected camera on the paired wall. [PR #84](https://github.com/bgrovogel/HomeOS/pull/84). |
| G9 | Links to open Home Assistant and its Devices & services page | `Household.html` | None | None | Unassigned | Decide whether Settings needs them |

## Assistant, speech and timers

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | Ask HomeOS typed commands: timers, add groceries, add or move calendar events with a review step | `commands.js` (`interpret`, `understandDate`) | `POST /api/v1/assistant/commands` and the Angular assistant handle timers, grocery edits and reviewed calendar changes. | MIG-14 | Migrated | Browser tests verify the scoped commands and confirmation for spoken grocery edits. |
| H2 | Local speech to text, up to 12 seconds of audio sent to the local server | `commands.js`, `mic.js`, `listen.ps1` | On-device browser recognition with text input fallback. | MIG-14 | Partial | The synthetic browser suite tests local-only recognition and unavailable or denied microphone states. Verify physical Pi recognition and typing fallback under MIG-18. |
| H3 | Browser timers with absolute deadlines, pause, resume, chime. Stored under `homeos.timers` | `commands.js` | Absolute-deadline timers in browser storage with pause, resume and chime. | MIG-14 | Partial | The browser suite covers the main lifecycle. Verify real kiosk audio under MIG-18. Decide how to handle legacy browser-local timers at cutover under MIG-19. |

## 3D house

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | Providence 3D model: orbit, zoom, select a room to fly in, top view, labels, 8-viewpoint tour, close-up | `Providence.html`, `three.min.js` | Angular 3D house route with the fictional model, orbit, zoom, top view, room labels and automatic tour. | MIG-17 | Partial | The synthetic scene and fallback pass browser tests. Household model assets are local references. |
| I2 | Walk mode with five stops, arrow keys, drag to look, zoom, Escape to leave | `Providence.html` (`walkFrame`) | Five guided stops, keyboard navigation and touch look-around. | MIG-17 | Partial | Browser checks cover guided views and reduced motion. Physical Pi display checks remain open. |
| I3 | Simulated controls: lights, shades, fan, garage, day and evening, all lights off | `Providence.html` (`preset`) | Lights, shades, fan, garage and climate simulation. | MIG-17 | Partial | Controls are tested with synthetic state. These controls send no device or service requests. |
| I4 | `Home.html` lightweight fallback page | `Home.html` | 2D floor plan available on request and when WebGL is unavailable. | MIG-17 | Partial | The browser suite verifies fallback, phone readability and room names on the 2D plan. Decide whether a standalone offline page remains required after cutover. |

## Operations and reference

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| J1 | Reference documents: station shopping list, network equipment list, 3D house reference | `Shopping.md`, `docs/LOCAL-REFERENCES.md`, `docs/HOUSE-3D.md` | Stay as documents | None | Not applicable | Not app features. Not migrated and not to be copied into the app |
| J2 | Home Assistant OS in a VirtualBox VM on the dashboard PC | README, `Start-HomeOS.cmd` | Not part of the app. HA stays independent | OPS-06 | Unknown | Reboot and health handling for the VM is undecided. Live HA changes require owner authorization |
| J3 | Backup of the legacy `private/` folder, restore by copying it back | README | `restore-copy` for offline SQLite recovery. Keep the key ring with the appropriate installation backup. | OPS-05, MIG-19 | Partial | An isolated synthetic database restored and reopened with matching recurring events. A live rehearsal and the deployment backup policy remain open. |
| J4 | Physical Pi 5 kiosk behavior (cold boot, recovery, rotation, sleep, wake, Ethernet loss, 24-hour load) | STANDARDS.md Pi 5 acceptance | Chrome viewport tests only | MIG-18, OPS-09 to OPS-12 | Not started | No Pi available to Forge. Emulation cannot certify physical behavior |

## Gaps and unknowns that need a decision

1. **C4 per-profile layouts and F6 old layout preferences.** UI-06 covers C4 and no item covers F6. Decide whether cutover waits or the new app starts from defaults.
2. **F2 tile styling, E7 overview grocery entry, C1 accent colors and G9 Home Assistant links.** Accept the differences or finish them before cutover.
3. **A7, H2 speech.** MIG-14 replaced Windows System.Speech with on-device browser recognition. Whether Chromium on the Pi offers it is not verified.
4. **A13 access code and A6, G1, G2 Home Assistant.** The new API has no replacement for the legacy launch code (#9). Home Assistant still needs a rehearsal against a real server.
5. **A14 live updates and B6 day rollover.** A screen left open shows out-of-date lists and, after midnight, the wrong day. **I4 standalone offline page** also needs a release decision.
6. **A1, J2, J3 production host.** The target host, startup after reboot, the HA VM, backup location and retention are not defined anywhere in the repository.
7. **A4, A9 live data.** Only household names, calendar events and profile colors have staging converters. The other sections are consumed by their owning modules. Live conversion needs Brandon's approval (MIG-19).
8. **J4 Pi behavior** has not been run. Physical Pi evidence is still needed.

## Keeping it current

Change the row when a MIG item lands, and record the commit or pull request that proves it. Do not tick the MIG-18 checkbox in [MIGRATION.md](../MIGRATION.md) until every row is Migrated, is Not applicable, or has a recorded decision from Brandon, and the checks in [the pilot guide](../ENGINEERING.md#pilot-install-start-and-diagnostics) pass on a release candidate.
