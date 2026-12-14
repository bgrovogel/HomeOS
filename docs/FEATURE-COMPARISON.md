# Legacy to new feature comparison

This matrix lists every legacy HomeOS entry point and feature next to its equivalent in the .NET and Angular application. It is the MIG-18 feature-by-feature comparison. The legacy dashboard stays authoritative until cutover ([MIGRATION.md](../MIGRATION.md)).

Built on 2026-12-13 (America/Chicago) from the legacy source files named in each row, [README.md](../README.md), [MIGRATION.md](../MIGRATION.md), [ENGINEERING.md](../ENGINEERING.md) and the code on `migration/profile-editor` at 49052f3 (MIG-12, MIG-13 and MIG-14 merged through pull request #29). MIG-15 to MIG-17 were open. The MIG-14 checkbox in MIGRATION.md was still unticked at that commit, so those rows are Partial until the tracker catches up.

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
| Migrated | 25 |
| Partial | 12 |
| Not started | 16 |
| Unassigned | 2 |
| Unknown | 3 |
| Not applicable | 2 |
| Total | 60 |

## Entry points and runtime

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Start HomeOS: starts the HomeOS-HA VirtualBox VM if it is powered off or saved, starts the Node server if port 4177 is silent, opens the browser | `Start-HomeOS.cmd` | `tools/pilot/Start-Pilot.ps1` starts the API and web preview on loopback and waits for health. It does not start a VM or a browser and has no start-after-reboot | MIG-18, OPS-06, MIG-19 | Partial | The production host and startup mechanism are undefined. Retiring this entry point is a MIG-19 step that needs Brandon's approval |
| A2 | Local-only HTTP listener on 127.0.0.1:4177 (`HOMEOS_PORT`). Host and Origin must match, JSON writes need a same-origin Origin | `server.mjs` | API on 127.0.0.1:5187 and web preview on 5188. `HOMEOS_API_PORT` and `HOMEOS_WEB_PORT` move them on main | HOST-01, MIG-18 | Partial | The new API stays on loopback through its launch URL. Host and Origin rejection (PR #26) and the port variables (PR #24) are on main, not on this branch |
| A3 | Static page routes: `/` Household, `/Providence.html`, `/Home.html`, `/three.min.js`, `shell.js`, `shell.css`, `commands.js`, `mic.js`, `hls.js` | `server.mjs` file map | Angular routes overview, calendar, import, profiles, chores, rewards, groceries, meals, settings in `web/dashboard-routes.ts` | MIG-10 to MIG-13 | Partial | No routes for devices, cameras or 3D yet (MIG-15 to MIG-17) |
| A4 | Whole-document sync: `GET /data`, `POST /data` with a `rev` check (409 when stale), 2 MB limit, previous revision kept in `previous.json` | `server.mjs`, `Household.html` | Per-module REST under `/api/v1` with version tags, SQLite schema 2 and pre-upgrade snapshots | MIG-09a to MIG-09c, MIG-11 to MIG-13 | Partial | Staging converts household names and calendar events only. Other sections are consumed module by module. Live conversion belongs to MIG-19 |
| A5 | `POST /connect` for calendar links: Google, Apple and Outlook ICS, owner, remove, refresh every ten minutes | `server.mjs`, `calendar-feed.mjs` | `/api/v1/calendar/feeds` (GET, POST, DELETE) and Calendar subscriptions in Angular | MIG-08a, MIG-08b | Migrated | Verified with simulated providers only. Live providers are unverified (MIGRATION.md) |
| A6 | `POST /connect` for Home Assistant, `/ha/login`, `/ha/callback` OAuth redirect, `private/ha-url.json` | `server.mjs`, `ha-auth.mjs` | None yet | MIG-15 | Not started | Test with the isolated HA instance only |
| A7 | `POST /listen`: up to 480 000 bytes of PCM to Windows System.Speech through `powershell.exe` | `server.mjs`, `listen.ps1`, `mic.js` | No server endpoint. The browser recognizes speech on the device (Web Speech API, `processLocally`) in `web/src/features/assistant/speech.ts` | MIG-14 | Partial | Merged in pull request #29 (49052f3). Recognition now depends on the browser. Needs a real Pi and Chromium check (MIG-18). The legacy `/listen` is intentionally not ported |
| A8 | Camera routes `/camera/snapshot\|stream/<entity>`, `/watch/<entity>` and `/media/...` HLS playlist proxy | `server.mjs`, `live.mjs` | None yet | MIG-16 | Not started | Use synthetic media. Cameras on the household network are out of bounds |
| A9 | Data files `private/house.json` (+ `previous.json`), `connections.json`, `ha-url.json` | `server.mjs`, README | SQLite pilot database plus Data Protection key ring. `stage-household` and `restore-copy` commands | MIG-09, MIG-19 | Partial | `connections.json` holds plaintext links and tokens and must never be imported (ENGINEERING.md). Conversion of live data is not done and needs approval |
| A10 | Windows DPAPI protection of Home Assistant refresh tokens | `ha-auth.mjs`, `ha-auth.test.mjs` | None yet | MIG-15 | Not started | The new protection scheme is not chosen. The legacy test runs only on Windows (pending CI/Windows when run elsewhere) |
| A11 | Home Assistant state summary into groups, refreshed every 30 seconds | `entities.mjs`, `server.mjs` | None yet | MIG-15 | Not started | Capability matrix from the isolated test instance is the starting point |
| A12 | Legacy checks: `npm test` (lint, calendar-feed and ha-auth unit tests, mutation, calendar and meals browser tests on port 4199) | `package.json`, `*.test.mjs`, `mutate.mjs` | NUnit, Vitest, Playwright and Stryker through `Verify.ps1` | MIG-02, QA-01 to QA-04 | Not applicable | Both suites run until legacy is retired (MIG-19) |

## Calendar

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Local appointments: person, date, optional same-day times, location, notes | `Household.html` (`saveAppointment`, `editAppointment`) | Calendar editor and `/api/v1/calendar/appointments` (create, read, update, delete) | MIG-07 | Migrated | Stale-version rejection added |
| B2 | Repeats: daily, weekday, weekly, monthly (skips months without the day), inclusive end date, skipped dates | `Household.html` (`repeatsOn`, `eventsFor`) | Core `repeatsOn` and `DailyAgenda` | MIG-03, MIG-04 | Migrated | Legacy parity fixtures and 400-year invariant in tests |
| B3 | Edit one occurrence creates an independent event. Removing one occurrence skips that date | `Household.html` | Occurrence-scoped update and delete in the editor | MIG-07 | Migrated |  |
| B4 | Day, week and month views with Sunday or Monday start, remembered in the browser | `Household.html` (`calendarMode`, `renderCalendar`) | Agenda views with preferences saved in browser storage | MIG-06 | Migrated | The legacy app remembers the choice per profile. Per-profile scoping in the new app is not documented |
| B5 | Owner filters with profile colors | `Household.html`, `shell.js` | Colored profile filters | MIG-06, MIG-11a | Migrated |  |
| B6 | Overview shows today's recurring appointments | `Household.html` | Calendar panel on the overview | MIG-10 | Unknown | Not verified that the new overview reproduces the today-only recurring summary |
| B7 | Read-only subscriptions with stale warnings and last good snapshot | `Household.html`, `server.mjs`, `calendar-feed.mjs` | Calendar subscriptions, `/api/v1/calendar/feeds` status, offline ICS file import | MIG-08a, MIG-08b | Migrated | Past week to 92 days ahead. Offline recovery of stale feeds is a MIG-18 check still to be run on a candidate build |

## Profiles

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | Add, rename and remove family profiles. Names and accent colors are shared on the server | `shell.js` (`addPerson`, `editPerson`, `updatePerson`) | Profiles screen and `/api/v1/household/profiles` | MIG-11a to MIG-11g | Migrated | Stable IDs and Family protection |
| C2 | Profile photos stored as square JPEG thumbnails | `shell.js` (`picture`, `avatar`) | Photo upload and crop in Angular, `/api/v1/household/profiles/{id}/photo` | MIG-11d, MIG-11e | Migrated |  |
| C3 | Removing a profile moves its events, feed assignments and chores to Family | `shell.js`, `Household.html` | Atomic ownership transfer on rename and remove | MIG-11f | Migrated |  |
| C4 | Who's home? profile switcher with a separate layout, menu order, favorites and last-selected profile per member in this browser | `shell.js` (`profileUI`, `loadProfile`), `homeos.lastProfile` | Not present. Layout preferences are per browser and per screen, not per profile | None | Unassigned | No MIG item covers per-profile layouts. Needs a decision: migrate or drop |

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

## Layout and display

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Customize: reorder tiles by drag or arrows, wide span, hide and restore, reset a view | `shell.js` (`layout`, `setupGrid`, `move`) | Panel order, per-panel visibility and reset on each screen | MIG-10a, MIG-10d | Migrated | Keyboard and touch ordering. No drag-and-drop |
| F2 | Tile style editor: width, automatic or fixed height, corner radius, padding, color, Restore default | `shell.js` (`styleTile`, `draftStyle`, `setStyle`) | Per-panel compact or full width only | MIG-10b | Partial | Height, radius, padding and color are not migrated |
| F3 | Navigation order editable and resettable | `shell.js` (`navigation`) | Navigation reorder and reset per screen | MIG-10f | Migrated |  |
| F4 | Display size and tile spacing | `shell.js` (`applyScale`) | Display scale and panel spacing | MIG-10e | Migrated | Per browser, not per profile |
| F5 | Independent layouts for Overview, Household, Devices, Cameras and Settings | `shell.js` | Per-screen order and visibility | MIG-10 | Partial | Devices and Cameras screens do not exist yet |
| F6 | Preferences stored in browser local storage under `homeos.layouts.v2` | `shell.js` | New keys `homeos.preview.<key>.v1`. Old layouts are not imported | MIG-19 | Unassigned | ENGINEERING.md says browser-local settings are not imported. Whether users start from defaults at cutover needs a decision |
| F7 | Unified shell navigation and frame embedding limited to the same origin | `shell.js`, `server.mjs` CSP | Dashboard navigation and `frame-ancestors 'self'` policy | MIG-10, QA-01 | Migrated |  |

## Smart home and cameras

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | Link a Home Assistant account (prefer a non-admin user) | `shell.js` Settings, `ha-auth.mjs` | None yet | MIG-15 | Not started |  |
| G2 | Device states grouped by category with refresh every 30 seconds | `Household.html` (`drawDevices`), `entities.mjs` | None yet | MIG-15 | Not started |  |
| G3 | Star a state as a favorite and show it in Overview favorites | `shell.js` (`toggleStar`, `starKey`) | None yet | MIG-15 | Not started |  |
| G4 | Sync failed and stale device data warnings | `server.mjs` | None yet | MIG-15 | Not started | Failure scenarios exist in the isolated HA instance |
| G5 | Camera snapshot tiles refresh every 15 seconds while visible | `shell.js` (`renderCameras`) | None yet | MIG-16 | Not started |  |
| G6 | Live viewer: HLS for native streams, multipart image stream otherwise. Close releases the stream | `shell.js` (`openCam`, `stopVideo`), `live.mjs` | None yet | MIG-16 | Not started |  |
| G7 | Watch here: up to two inline streams, a third replaces the oldest | `shell.js` (`stopWall`, `addWallControl`) | None yet | MIG-16 | Not started |  |
| G8 | Camera shortcuts added to the overview | `shell.js` | None yet | MIG-16 | Not started |  |

## Assistant, speech and timers

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | Ask HomeOS typed commands: timers, add groceries, add or move calendar events with a review step | `commands.js` (`interpret`, `understandDate`) | `POST /api/v1/assistant/commands` and the Assistant feature in Angular (grocery adds, timers, calendar add or move with a review form) | MIG-14 | Partial | Merged in pull request #29 (49052f3). Tracker box unticked. Device phrases are refused. Legacy parity fixtures not rerun by MIG-18 |
| H2 | Local speech to text, up to 12 seconds of audio sent to the local server | `commands.js`, `mic.js`, `listen.ps1` | On-device browser speech to text in the Assistant feature. Audio is not sent to the server | MIG-14 | Partial | Merged in pull request #29 (49052f3). The 12 second limit is kept. Works only where the browser offers on-device English recognition. Untested on the Pi |
| H3 | Browser timers with absolute deadlines, pause, resume, chime. Stored under `homeos.timers` | `commands.js` | Browser timers kept as absolute deadlines in the Assistant feature | MIG-14 | Partial | Merged in pull request #29 (49052f3). Storage key and chime behavior differ from legacy. Not checked against the legacy storage |

## 3D house

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | Providence 3D model: orbit, zoom, select a room to fly in, top view, labels, 8-viewpoint tour, close-up | `Providence.html`, `three.min.js` | None yet | MIG-17 | Not started | Simulation only. Retain asset licenses (THREE-LICENSE.txt) |
| I2 | Walk mode with five stops, arrow keys, drag to look, zoom, Escape to leave | `Providence.html` (`walkFrame`) | None yet | MIG-17 | Not started |  |
| I3 | Simulated controls: lights, shades, fan, garage, day and evening, all lights off | `Providence.html` (`preset`) | None yet | MIG-17 | Not started | Must stay simulated. No real devices |
| I4 | `Home.html` lightweight fallback page | `Home.html` | None yet | MIG-17 | Unknown | MIG-17 does not mention the fallback page |

## Operations and reference

| ID | Legacy feature or entry point | Legacy source | New-app equivalent | Owner | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| J1 | Reference documents: station shopping list, network equipment list, 3D house reference | `Shopping.md`, `docs/LOCAL-REFERENCES.md`, `docs/HOUSE-3D.md` | Stay as documents | None | Not applicable | Not app features. Not migrated and not to be copied into the app |
| J2 | Home Assistant OS in a VirtualBox VM on the dashboard PC | README, `Start-HomeOS.cmd` | Not part of the app. HA stays independent | OPS-06 | Unknown | Reboot and health handling for the VM is undecided. The live HA is out of bounds for Forge |
| J3 | Backup of the legacy `private/` folder, restore by copying it back | README | `restore-copy` for the pilot database. Key ring backed up separately | OPS-05, MIG-19 | Partial | No backup procedure for the new store beyond the pre-upgrade snapshot. Backup location and retention are undecided |
| J4 | Physical Pi 5 kiosk behavior (cold boot, recovery, rotation, sleep, wake, Ethernet loss, 24-hour load) | STANDARDS.md Pi 5 acceptance | Chrome viewport tests only | MIG-18, OPS-09 to OPS-12 | Not started | No Pi available to Forge. Emulation cannot certify physical behavior |

## Gaps and unknowns that need a decision

1. **C4 per-profile layouts and F6 old layout preferences.** No MIG item owns them. Brandon decides whether the new app reproduces them or starts from defaults.
2. **F2 tile styling.** Only width is migrated. Height, radius, padding and color have no owner.
3. **A7, H2 speech.** MIG-14 replaced Windows System.Speech with on-device browser recognition. Whether Chromium on the Pi offers it is not verified.
4. **A6, A10 Home Assistant token protection.** The legacy design uses Windows DPAPI. The new design is not chosen.
5. **I4 `Home.html` fallback** and **B6 today-only recurring summary** need a check.
6. **A1, J2, J3 production host.** The target host, startup after reboot, the HA VM, backup location and retention are not defined anywhere in the repository.
7. **A4, A9 live data.** Only household names, calendar events and profile colors have staging converters. The other sections are consumed by their owning modules. Live conversion needs Brandon's approval (MIG-19).
8. **J4 Pi behavior** has not been run. No Pi is available to Forge.

## Keeping it current

Change the row when a MIG item lands, and record the commit or pull request that proves it. Do not tick the MIG-18 checkbox in [MIGRATION.md](../MIGRATION.md) until every row is Migrated, is Not applicable, or has a recorded decision from Brandon, and the checks in [the pilot guide](../ENGINEERING.md#pilot-install-start-and-diagnostics) pass on a release candidate.
