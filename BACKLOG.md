# HomeOS feature backlog

[Migration tracker](MIGRATION.md) — existing feature parity comes before new features.

[Project guide](README.md) · [Station budget](Shopping.md) · [Local references](docs/LOCAL-REFERENCES.md)

## Delivery order

The checklist below is the work inventory. Use the [migration tracker](MIGRATION.md) for parity and cutover sign-off, the [feature comparison](docs/FEATURE-COMPARISON.md) for legacy acceptance checks, and [GitHub issues](https://github.com/bgrovogel/HomeOS/issues) for individual defects and decisions. Verify the current code before reopening or closing an item. Record the PR and test evidence with the owning item.

| Order | Work | Done when |
| --- | --- | --- |
| 1 | Stabilize the Angular pilot. Verify the actual camera inventory (CAM-01, HA-07). Include CAM-04 stream recovery in the paired rehearsal. Check the pinned-camera modes from CAM-02 during the paired rehearsal. Track new CI failures separately. | A paired browser shows the expected camera list, opens the selected camera and recovers when access or media expires. Record live checks separately from synthetic playback. |
| 2 | Close MIG-15 and finish software verification for MIG-18 in small changes. Verify Home Assistant sign-in, connection health and entity inventory from Settings. Refresh the feature comparison and test startup, recovery and the remaining parity gaps. | Record the software parity and recovery results and keep required provider, physical Pi and rehearsal checks open until verified. |
| 3 | Prepare rollout and cutover. Complete applicable OPS-01 through OPS-05 gates before connecting a second screen to the live household. Test the physical Pi with an isolated pilot and rehearse conversion and rollback on an isolated copy to close MIG-18 before owner-approved live cutover (MIG-19). Tidy docs and legacy files in QA-15 once retirement is approved. | The approved cutover has verified backup, recovery and rollback. One wired Pi 5 passes touch, kiosk, camera, microphone, speaker and timer checks before wider rollout or further purchases. |
| 4 | Improve daily family use. Start Google Calendar with account linking and calendar selection for one family member (GGL-01 through GGL-04), then add two-way edits. Keep published ICS subscriptions read-only. Add Apple and Outlook and work through the shared calendar, groceries, recipes, meal planning, profiles, chores and rewards checklists. | Connections are set up in HomeOS and assigned to family members. Provider writes, conflict handling, editable shared lists and daily family workflows have test evidence. |
| 5 | Expand dashboard customization and smart-home controls. Apply UI-01 through UI-12 across the existing widgets. Start with a permitted light or switch (HA-03 through HA-05), then expand to the device brands in the inventory, camera features and voice. | A family member can customize their screen in the UI. Commands show confirmed outcomes and specific errors. High-impact device access is scoped by account and screen. |
| 6 | Refine the house model and add automations. Use the survey for the exterior and local measurements and photos for the interior (MAP-01 through MAP-09). Add editable scenes, routines, alerts and opt-in improvement suggestions (AUTO-01 through AUTO-09). | The private model matches the measured layout, performs acceptably on a Pi and shows mapped device states. Rule changes are reviewable and reversible. |
| 7 | Prepare for other households and optional hosting (PROD-01 through PROD-09). | A clean install works with different hardware. Distribution, updates, export, privacy, licenses and hosting isolation have acceptance evidence. |

Within each stage, take one user-visible improvement or defect at a time. Keep build and regression checks running alongside feature work. When hardware, a provider account or a live rollout decision blocks an item, record the dependency and continue with the next independent item. Keep household configuration, floor-plan imagery and account details in local storage. See the [local references guide](docs/LOCAL-REFERENCES.md).

## How to track work

- Each unchecked item is open work or a verification step. Some features already exist in part. Check the remaining outcome before rebuilding anything.
- Keep IDs stable. Append new IDs within a section. Mark the active item in bold and record blockers beside it. On completion check the box and append the commit or PR and test evidence.
- For each feature provide applicable no-code editing, accessible touch controls, persistence, error recovery and regression tests. Run npm test and verify GitHub checks. Record hardware or provider checks separately.
- Use the delivery order to choose the next item. The backlog combines agreed goals with proposed implementation tasks. The IDEA section is optional brainstorming. Priorities are proposed and do not authorize purchases, account changes or deployment.
- Keep addresses, credentials, feed URLs, personal schedules and household photos out of this file.

## Index

| Area | Priority | Scope |
| --- | --- | --- |
| [GGL](#ggl) | First new integration | Google Calendar two-way sync |
| [CAL](#cal) | Family essentials | Other providers and shared calendar |
| [GRO](#gro) | Family essentials | Groceries and pantry |
| [REC](#rec) | Family essentials | Recipe library and cooking |
| [MEAL](#meal) | Family essentials | Meal planning |
| [FAM](#fam) | Planned | Family command center and chores |
| [UI](#ui) | Planned | One interface and no-code customization |
| [VOICE](#voice) | Planned | Voice, timers and audio |
| [HA](#ha) | Planned | Home Assistant and device control |
| [CAM](#cam) | Planned | Protect and camera wall |
| [MAP](#map) | Planned | 3D house and property |
| [AUTO](#auto) | Planned | Automations and continuous improvement |
| [OPS](#ops) | Before rollout | Local hosting, privacy and wall stations |
| [QA](#qa) | Every project | Testing and release quality |
| [PROD](#prod) | Before distribution | Additional households |
| [IDEA](#idea) | Consider | Additional proposals for family review |

<a id="ggl"></a>

## Google Calendar two-way sync

- [ ] GGL-01 Register the local OAuth client and document consent setup and required scopes
- [ ] GGL-02 Link a Google account to a chosen family member and verify callback state
- [ ] GGL-03 Protect refresh tokens locally and handle expiry, revocation and reconnect
- [ ] GGL-04 Choose multiple calendars, display names, colors and a default write destination
- [ ] GGL-05 Import events with provider IDs and distinguish editable calendars from read-only ones
- [ ] GGL-06 Sync incremental changes and deletions across pages and recover expired sync tokens
- [ ] GGL-07 Create events from HomeOS and confirm they appear in Google
- [ ] GGL-08 Update time, location, notes and ownership without losing provider metadata
- [ ] GGL-09 Delete events with confirmation and propagate remote cancellations
- [ ] GGL-10 Round-trip recurring series, single exceptions and future occurrences
- [ ] GGL-11 Prevent duplicates when an ICS feed and an account overlap
- [ ] GGL-12 Queue offline writes, retry rate limits and resolve simultaneous edits
- [ ] GGL-13 Show last successful sync, pending writes, errors and a manual retry per calendar
- [ ] GGL-14 Disconnect cleanly and offer a choice about retaining cached events
- [ ] GGL-15 Verify both directions with a disposable calendar on two devices before family rollout

<a id="cal"></a>

## Other providers and shared calendar

- [ ] CAL-01 Connect Apple calendars privately via CalDAV and document credential setup
- [ ] CAL-02 Verify Apple create, edit, delete, recurrence and conflict handling
- [ ] CAL-03 Connect Microsoft Outlook accounts and select calendars via Microsoft Graph
- [ ] CAL-04 Verify Outlook create, edit, delete, recurrence and conflict handling
- [ ] CAL-05 Support multiple accounts per person and family-wide calendar overlays
- [ ] CAL-06 Enforce private, shared, free/busy and guest visibility across every view
- [ ] CAL-07 Support cross-midnight and multi-day events throughout the displayed range
- [ ] CAL-08 Handle travel time zones, floating times and daylight saving transitions
- [ ] CAL-09 Load dates outside the fixed ICS window and handle exceptions moved into view
- [ ] CAL-10 Drag appointments between dates and resize durations with touch and keyboard alternatives
- [ ] CAL-11 Add custom recurrence intervals, end counts and edit-this-and-future scope
- [ ] CAL-12 Manage invitations, attendance responses and organizer permissions
- [ ] CAL-13 Warn about overlapping events and suggest free family time
- [ ] CAL-14 Add birthdays, anniversaries and annual reminders
- [ ] CAL-15 Offer configurable reminders, snooze and per-person notification delivery
- [ ] CAL-16 Search events and filter by calendar, category and family member. Title search and all-day or timed filters work with the person filter in the displayed period. Source calendars and categories still need their own identifiers.
- [ ] CAL-17 Confirm calendar changes from voice and send them to the selected provider

<a id="gro"></a>

## Groceries and pantry

- [ ] GRO-01 Create, rename, archive and share multiple shopping lists
- [ ] GRO-02 Assign items to stores and maintain store-specific aisle order
- [ ] GRO-03 Categorize items automatically with editable overrides
- [ ] GRO-04 Separate amount, unit, product, brand and notes in the item editor
- [ ] GRO-05 Combine compatible units and repeated ingredients across meals
- [ ] GRO-06 Keep incompatible quantities separate and preview uncertain matches
- [ ] GRO-07 Track grocery sources so changing dinner can reconcile items safely
- [ ] GRO-08 Support concurrent edits across phones and wall screens without losing changes
- [ ] GRO-09 Build a one-handed mobile shopping mode with large targets
- [ ] GRO-10 Attach product photos and scan barcodes
- [ ] GRO-11 Keep purchase history and suggest frequently purchased items
- [ ] GRO-12 Track pantry quantities, expiration dates and low-stock thresholds
- [ ] GRO-13 Subtract available pantry items before meal shopping
- [ ] GRO-14 Track estimated prices, actual spending and budgets by store
- [ ] GRO-15 Add voice removal, quantity changes, list selection and undo

<a id="rec"></a>

## Recipe library and cooking

- [ ] REC-01 Import recipes from URLs with preview, attribution and editable fields
- [ ] REC-02 Scan printed recipes and handwritten recipe cards with review before saving
- [ ] REC-03 Add categories, collections, tags and filters
- [ ] REC-04 Capture prep time, cook time, total time and yield
- [ ] REC-05 Store nutrition information with source and serving basis
- [ ] REC-06 Add family ratings, comments and preferences
- [ ] REC-07 Flag dietary restrictions and allergens for human review
- [ ] REC-08 Offer ingredient substitutions and show which recipe they affect
- [ ] REC-09 Scale ranges, package sizes and fractions with manual overrides
- [ ] REC-10 Suggest recipes from pantry contents and missing ingredients
- [ ] REC-11 Build full-screen step-by-step cooking mode with progress and resume
- [ ] REC-12 Create named timers from recipe steps and support voice navigation
- [ ] REC-13 Store larger recipe photos outside the shared household record
- [ ] REC-14 Preserve planned dinners when deleting or merging recipes

<a id="meal"></a>

## Meal planning

- [ ] MEAL-01 Plan breakfast, lunch, dinner, snacks and custom meal slots
- [ ] MEAL-02 Offer monthly planning and drag, copy or swap meals between dates
- [ ] MEAL-03 Schedule recurring meals and reusable week templates
- [ ] MEAL-04 Track leftover portions and reserve them for future meals
- [ ] MEAL-05 Let family members nominate and vote for dinners
- [ ] MEAL-06 Generate an editable plan using preferences, pantry supplies and recent meals
- [ ] MEAL-07 Account for busy evenings and available prep time
- [ ] MEAL-08 Estimate costs per meal and for the week
- [ ] MEAL-09 Schedule thawing, prep and cooking reminders
- [ ] MEAL-10 Review a date range of meals before sending quantities to selected grocery lists

<a id="fam"></a>

## Family command center and chores

- [ ] FAM-01 Create personalized morning, daytime and evening summaries
- [ ] FAM-02 Show appointment countdowns, upcoming chores, dinner and shopping highlights
- [ ] FAM-03 Add shared sticky notes and announcements with expiration and acknowledgments
- [ ] FAM-04 Review profile creation, photo changes, renaming and removal across linked records
- [ ] FAM-05 Separate sign-in identity from display profiles and support fast switching
- [ ] FAM-06 Assign household administrator, adult, child and guest permissions
- [ ] FAM-07 Add configurable chore reminders and overdue notifications
- [ ] FAM-08 Support rotating assignments, swaps and vacation pauses
- [ ] FAM-09 Review reward approvals, corrections and points history per child
- [ ] FAM-10 Deliver alerts to selected screens and people with quiet hours

<a id="ui"></a>

## One interface and no-code customization

Design for a shared family display first. A person walking past should be able
to see what comes next, whose turn it is and what needs attention. Give common
tasks large controls that work without a keyboard. Let each room or family
member choose the information that matters there. Keep setup and editing
out of the everyday view, and let people try changes before sharing them.

- [x] UI-01 Audit every page for consistent navigation, back behavior, dialogs and visual hierarchy. [Navigation checks](MIGRATION.md#ui-01-navigation-and-page-hierarchy).
- [x] UI-02 Give all widgets touch movement, keyboard ordering and independent width and height. [Overview layout checks](MIGRATION.md#ui-02-overview-widget-layout).
- [x] UI-03 Offer shape, corner radius, spacing, typography, colors and density controls. [Appearance checks](MIGRATION.md#ui-03-widget-appearance).
- [x] UI-04 Make headings, icons, shortcuts and visible actions editable. [Widget controls](MIGRATION.md#ui-04-widget-headings-and-controls).
- [x] UI-05 Create multiple named dashboards and duplicate widgets with independent settings. [Dashboard checks](MIGRATION.md#ui-05-named-dashboards-and-independent-widget-copies).
- [x] UI-06 Save layouts by screen and profile with optional sync between screens. [Profile layout checks](MIGRATION.md#ui-06-display-and-profile-layouts).
- [x] UI-07 Add layout templates, preview, undo, reset, backup and restore
  - [x] [Undo dashboard edits](MIGRATION.md#ui-07-dashboard-undo) on the active display, including shared layouts.
  - [x] [Preview starter templates](MIGRATION.md#ui-07-layout-templates-and-preview) before creating a separate dashboard.
  - [x] [Reset, back up and restore dashboard layouts](MIGRATION.md#ui-07-dashboard-backup-and-restore) with a preview and Undo.
- [x] UI-08 Prevent accidental wall-screen edits with a layout lock. [Display lock checks](MIGRATION.md#ui-08-display-layout-lock).
- [x] UI-09 [#152](https://github.com/bgrovogel/HomeOS/pull/152) Keep hidden widgets discoverable and recoverable. [Checks](MIGRATION.md#ui-09-hidden-overview-panels).
- [x] UI-10 Test phone, tablet, portrait wall display and desktop layouts at large text sizes. [Checks](MIGRATION.md#ui-10-large-text).
- [x] UI-11 Support dark, light, high-contrast and reduced-motion preferences. [Checks](MIGRATION.md#ui-11-display-preferences).
- [x] UI-12 Show consistent offline, stale, empty, loading and retry states. [Checks](MIGRATION.md#ui-12-data-availability).
- [x] UI-13 Tokens foundation and ThemeService with built-in Soft Violet (issue #88). Slice 1 of the owner-directed UI overhaul: vendored fonts and icons, no-flash mode boot, legacy variable shim and raw-colour CI checks. PR #89 merged with passing CI. The built site now ships the font, icon and npm license notices (#91, #62); a browser test fetches them.
- [x] UI-14 Shared UI primitives and Direction D app shell (issue #92). Slice 2 of the owner-directed UI overhaul: semantic `--hos-*` primitives, wall rail, desktop grouped sidebar, phone tab bar, persistent home-control strip and quick add, with every existing route kept. PR #95 merged with passing CI.
- [x] UI-15 Migrate Overview (Today) and Calendar to Direction D Soft Violet (issue #98). Slice 3a of the owner-directed UI overhaul: Today heading, family calendar cards, person-slot colours, Go to date, and the Overview camera widget, with the developer import preview kept reachable from its panel switch. PR #99 merged with passing CI.
- [x] UI-16 Migrate Chores and Rewards to Direction D Soft Violet (issue #100). Slice 3b of the owner-directed UI overhaul: per-person chore cards, chore library dialogs, reward catalog, points history and `--hos-person-*` profile slots, with the existing completion, undo, edit and redemption journeys kept. PR #101 merged with passing CI.
- [x] UI-17 Migrate Meals and Lists to Direction D Soft Violet (issue #103). Slice 3c of the owner-directed UI overhaul: week plan, plan dinner, shopping review, recipe dialogs and the shared grocery list, with the existing dinner, recipe and grocery journeys kept. PR #105 merged with passing CI.
- [x] UI-18 Migrate Devices to Direction D Soft Violet (issue #104). Slice 3d of the owner-directed UI overhaul: Devices heading, entity cards, category chips, favorites, stale and empty states, Overview device summaries and the Home Assistant Settings card, with the existing search, filter, favorite and connection journeys kept. PR #106 merged with passing CI.
- [x] UI-19 Migrate House and Cameras to Direction D Soft Violet (issue #107). Slice 3e of the owner-directed UI overhaul: House view, room control, whole-home panels, camera tiles, viewer Retry/Close and Arrange cameras, with the existing simulated house and camera journeys kept. PR #109 merged with passing CI. The 2D plan label overlap (#111) is fixed by shortening the three bedroom names on the plan only; a browser test checks that each name fits its room at three screen sizes.
- [x] UI-20 Open screens pick up other screens' changes every ten seconds while visible (#135). A failed background refresh keeps the last result; only the calendar says so.
- [x] UI-21 Screens left open past midnight move to the new day; a day chosen on purpose stays (#136).
- [x] UI-22 [#149](https://github.com/bgrovogel/HomeOS/pull/149) Align Settings, display permissions and Overview controls with the shared UI. Verify light and dark themes, mobile and wall widths, touch and keyboard navigation. [Checks](MIGRATION.md#ui-22-settings-and-overview-controls).
- [x] UI-23 [#151](https://github.com/bgrovogel/HomeOS/pull/151) Migrate the remaining legacy styling in Profiles, Ask HomeOS and the global stylesheet. Remove the remaining colour and variable exceptions from the theme checks after migration.

<a id="voice"></a>

## Voice, timers and audio

- [ ] VOICE-01 Support local speech recognition from Pi stations and phones
- [ ] VOICE-02 Offer opt-in wake word, push-to-talk, microphone mute and visible listening state
- [ ] VOICE-03 Add spoken responses, volume controls and room-specific speaker routing
- [ ] VOICE-04 Manage multiple named timers with pause, resume, extend, cancel and restart recovery
- [ ] VOICE-05 Route alarms to selected rooms and show synchronized countdowns
- [ ] VOICE-06 Resolve ambiguous names and dates and support correction before execution
- [ ] VOICE-07 Control permitted lights, climate, media and scenes by room
- [ ] VOICE-08 Prevent untrusted voice commands from performing sensitive actions
- [ ] VOICE-09 Test real family names, kitchen noise, echo and speech recognition failures

<a id="ha"></a>

## Home Assistant and device control

After connection visibility in MIG-15, verify one authorized live Protect feed in the Angular camera wall before expanding to multiple streams. Start device commands with a small set of explicitly enabled lights and switches, and confirm the resulting state in Home Assistant. See [device pairing and authorization](https://github.com/bgrovogel/HomeOS/issues/9).

- [ ] HA-01 Verify the configured coordinates, time zone, weather and sunrise settings in HA and HomeOS
- [ ] HA-02 Inventory linked entities, rooms, missing devices and supported actions
- [ ] HA-03 Build a no-code device binding editor with names, icons, rooms and favorites
- [ ] HA-04 Show live state changes and recover from disconnections without duplicate commands
- [ ] HA-05 Add permission-checked commands with pending, confirmed, failed and unavailable states
- [ ] HA-06 Document local versus cloud dependencies and test internet outages for each integration
- [ ] HA-07 Verify UniFi Network and Protect inventory against the local equipment inventory and flag offline equipment
- [ ] HA-08 Integrate Aladdin Connect garage status and confirmed authorized actions
- [ ] HA-09 Integrate Denon AVR power, inputs, zones and volume limits
- [ ] HA-10 Integrate Roborock room cleaning, docking and maintenance reminders
- [ ] HA-11 Integrate ecobee temperatures, schedules, modes and temporary holds
- [ ] HA-12 Verify Dreo models and expose supported fan and climate settings
- [ ] HA-13 Map Govee groups, brightness, colors and scenes
- [ ] HA-14 Map Tapo plugs, lights and any supported sensors
- [ ] HA-15 Map YoLink sensors and alerts with battery status
- [ ] HA-16 Verify Sleep Number support and restrict personal bed data by profile
- [ ] HA-17 Check Kwikset model and hub compatibility, lock status and authorized controls
- [ ] HA-18 Commission Shelly 1 Gen4 after installation and verify intended state and controls
- [ ] HA-19 Assess Matter, Thread, Zigbee and Z-Wave needs before purchasing bridges

<a id="cam"></a>

## Protect and camera wall

- [ ] CAM-01 Verify all seven listed camera and entry devices and label their actual locations
- [x] CAM-02 Let each screen select Snapshot or Live feed when opening pinned Overview cameras. Preferences are saved in the browser, alongside camera layout and pins.
- [ ] CAM-03 Measure live startup time, stream limits and Pi performance before raising the two-stream cap
- [x] CAM-04 Recover frozen feeds and clearly label stale images and fallback modes. PRs #114 and #119 cover image and HLS recovery. The paired pilot passed sustained live playback, a 30-second browser pause, labeled snapshot fallback and live retry. See [verification evidence](MIGRATION.md#cam-04-live-verification).
- [ ] CAM-05 Show doorbell calls on chosen displays with quiet hours
- [ ] CAM-06 Verify supported two-way talk, mute controls and speaker routing
- [ ] CAM-07 Offer PTZ presets and controls where supported
- [ ] CAM-08 Surface authorized Protect event history and playback links
- [ ] CAM-09 Enforce camera visibility by user and screen including guest and idle modes
- [ ] CAM-10 Camera feeds are slow and never look live (#141). Wall pictures now refresh every 5 seconds (the legacy wall never refreshed them), and the Local pilot requests low-delay video. Delay on the owner\'s equipment is still unmeasured, and WebRTC has not been evaluated. [Player checks](MIGRATION.md#cam-10-live-playback-delay).

<a id="map"></a>

## 3D house and property

- [ ] MAP-01 Use the survey for exterior footprint, orientation and lot boundaries
- [ ] MAP-02 Reconcile the mirrored interior with measured rooms and actual openings
- [ ] MAP-03 Use homeowner photos to refine surfaces, cabinetry, furniture and proportions
- [ ] MAP-04 Improve realistic lighting, shadows and animated day and night transitions
- [ ] MAP-05 Animate doors, lighting, fans and other fixtures from confirmed states
- [ ] MAP-06 Replace simulated controls with mapped HA entities and label unmapped fixtures
- [ ] MAP-07 Place camera markers with live-view launch and light controls by room
- [ ] MAP-08 Add editable device positions, labels, room boundaries and saved viewpoints
- [ ] MAP-09 Measure frame rate on Pi hardware and supply a lightweight 2D floor plan

<a id="auto"></a>

## Automations and continuous improvement

- [ ] AUTO-01 Build an editable scene and rule library with triggers, conditions and actions
- [ ] AUTO-02 Create morning, bedtime, away, arrival, movie and dinner routines
- [ ] AUTO-03 Use presence, time, daylight and room occupancy with manual overrides
- [ ] AUTO-04 Add configurable notifications for open doors, leaks and device outages
- [ ] AUTO-05 Explain what triggered each automation and show a run history
- [ ] AUTO-06 Detect recurring overrides, failed rules and repeated manual actions
- [ ] AUTO-07 Suggest improvements locally with preview, approval, rollback and opt-out
- [ ] AUTO-08 Prevent runaway loops and define safe behavior when sensors are stale
- [ ] AUTO-09 Keep sensitive actions and automatic code changes under explicit human control

<a id="ops"></a>

## Local hosting, privacy and wall stations

- [ ] OPS-01 Before LAN access, require authentication, authorization and session expiry on every route
- [ ] OPS-02 Before LAN access, protect browser requests and set up trusted HTTPS on the local network
  - Step 1 of the [paired devices design](docs/superpowers/specs/2026-12-29-device-pairing-design.md) is in: Local and Hybrid admit only paired browsers (#9). Network listening, trusted HTTPS and Pi setup are steps 2 and 3.
  - The local preview runner now drops inherited Kestrel endpoint and port settings, which could move the API off loopback (#96). Development now refuses non-loopback listening addresses like Local and Hybrid (#66, owner decision). The rest of OPS-02 is open.
- [x] OPS-03 Pair a Local camera display once and revoke its camera access in Settings. [Restart checks](MIGRATION.md#ops-03-trusted-camera-displays).
  - [x] OPS-03a Manage paired camera displays from Settings, grant individual cameras and remove another browser. [Local operator guide](web/src/features/cameras/README.md#paired-displays).
  - [ ] OPS-03b Extend station permissions beyond camera access and support secure management across stations when authenticated LAN access ships.
- [ ] OPS-04 Protect stored credentials and feed URLs and redact private details from logs
  - Part done: the new API's Data Protection key ring (PR #27, issue #8). The box stays open until every item below is done or decided. Tracking issue: #38. Use synthetic folders and data only; never read or change live private/ files.
  - [ ] OPS-04a Legacy plaintext secrets. private/connections.json holds feed URLs (bearer credentials) and any manually supplied Home Assistant token in clear text (Sentinel S-M2/F-03). Done when Brandon has chosen a path and it is carried out: either re-link feeds in the new API at cutover (MIG-19), rotate each provider link, delete the legacy file and drop the manual token path, or add current-user DPAPI protection to the legacy server (Sentinel option A, not recommended). Any code change needs a failing synthetic-data test first. README.md backup advice for private/ changes with it. Decision needed.
  - [ ] OPS-04b ACLs on Windows for private/, the key ring directory and private/launch-token. Done when a check on a synthetic folder proves the owner-only result (icacls or equivalent, run on windows-latest) and any code that sets it has a test. Brandon runs the read-only listing on his real folders himself; no agent opens them.
  - [ ] OPS-04c Key protection for Linux, macOS and Raspberry Pi. Today the key XML is unencrypted in a 0700 directory. Done when Brandon decides between that plus full-disk encryption and certificate protection, and ENGINEERING.md and its tests match. Decision needed.
  - [ ] OPS-04d Log and output redaction beyond the key ring. Cover the legacy server and the new API: the link request must not print its URL (Sentinel F-06), no response, problem detail or log line carries a feed URL or token, and the stored value contains no URL text. Done when each is covered by a synthetic-data test that failed first.
  - [ ] OPS-04e Old key ring left behind after upgrade. Tracked in issue #42 (key ring housekeeping, D-8). Done when its acceptance criteria are met.
  - Open decisions for Brandon (none made yet): key ring location, either the default user data folder or an explicit directory included in backups; relink existing calendar links once after the upgrade or request an automatic migration; the OPS-04a path; the OPS-04c choice; and run HomeOS under one consistent Windows account because DPAPI keys belong to the account. Development keeps its keys in memory unless he asks otherwise.
- [ ] OPS-05 Back up household data, settings, HA configuration and device mappings and rehearse recovery
- [ ] OPS-06 Start HomeOS and the HA VM after reboot with health checks and recovery
- [ ] OPS-07 Make data upgrades reversible and handle storage limits and simultaneous writes
- [ ] OPS-08 Refresh Shopping.md with current budget, reuse options and per-station costs
- [ ] OPS-09 Pilot one Ethernet-connected Pi touchscreen with microphone, speakers and suitable power
- [ ] OPS-10 Check mounting, ventilation, cabling and switch power budget before additional purchases
- [ ] OPS-11 Configure kiosk launch, reconnect, sleep, wake and night brightness
- [ ] OPS-12 Test touch, audio, video and offline operation before rolling out more stations
- [ ] OPS-13 Document repeatable station provisioning, updates and rollback

- [ ] Add a local diagnostics viewer with log and metric retention, explicit export and redacted support bundles.
- [ ] Design household feature usage analytics with a defined purpose, consent and retention before collecting activity.

<a id="qa"></a>

## Testing and release quality

- [ ] QA-01 Extend unit coverage to shopping, recipe scaling, profiles, voice and layout persistence
- [ ] QA-02 Add contract tests for each calendar provider and HA using sanitized fixtures
- [ ] QA-03 Test provider outages, timeouts, permission loss, retries and write conflicts
- [ ] QA-04 Expand mutation testing beyond the eight calendar changes and report survivors
- [ ] QA-05 Collect coverage by module and enforce reviewed thresholds in CI
- [ ] QA-06 Lint inline browser code and check shared globals and types
- [ ] QA-07 Add screenshot comparisons for core pages and widget sizes
- [ ] QA-08 Automate accessibility checks and manually verify keyboard and screen reader flows
- [ ] QA-09 Test phone and tablet browsers, touch gestures and physical Pi displays
- [ ] QA-10 Add multi-client end-to-end tests for simultaneous family activity
- [ ] QA-11 Measure boot time, stream load, memory growth and 24-hour stability
- [ ] QA-12 Exercise backup restore, migration failure, crash recovery and data integrity
- [ ] QA-13 Test authorization boundaries and add dependency and secret scanning
- [ ] QA-14 Require passing checks before merge and document emergency rollback
- [ ] QA-15 After migration, organize the repository by ownership. Group architecture, migration, setup, and verification docs under `docs/`; put legacy runtime files and tests in dedicated folders. Keep required root-level configuration and supported entry points discoverable, regenerate `MAP.md`, and verify links, CI, and startup.
- [x] QA-16 Reproduce recurring CI failures by job and platform, add targeted regression coverage where applicable, and record the verified fix or transient rerun in the owning PR. PR #112 merged with passing CI. Delays in saving groceries and starting Angular reproduced both races. Tests now wait for the saved state and the page heading before proceeding. Issue #117: the agenda comparison now checks only the events it seeds, because other specs add appointments to the shared preview API. A temporary extra appointment reproduced the failure first. The Rewards axe scan now waits for the page heading; delaying page requests reproduced that race first. Issue #130 and the dinner-card failure in #124 were shared-data races, reproduced with forced delays and fixed; test durations showed the remaining timeouts came from WebGL rendering on the hosted CPU, so those tests now run one at a time and, in CI, after the others.
- [x] QA-17 Keep CI short and controllable: run only the jobs a change needs, cancel superseded runs, allow checks to be turned off, and run mutation testing only for Core changes or by hand. PR #113 merged with passing CI. Job selection tests and the full Windows workflow passed. A later review found two changes that skipped a job they need (tool scripts skipped root lint; web/dev-ports.ts skipped the tool tests). Both are fixed with tests that failed first, and secret scanning runs on every push again.
- [x] QA-18 Close small test and notice gaps (#33, #46, #60, #90, #127): one rule per rejected cookbook draft, command cases, a guard test over every write route, a wider raw-colour check and notices for the libraries inside the camera player. Verified with `npm test` and `Verify.ps1`; some QA-18 commits are labelled QA-17 by mistake.

<a id="idea"></a>

## Additional proposals for family review

- [ ] IDEA-01 Offer a printable weekly calendar and grocery checklist
- [ ] IDEA-02 Export family recipes and calendars in portable formats
- [ ] IDEA-03 Create a household maintenance calendar for filters, warranties and seasonal chores
- [ ] IDEA-04 Add a shared packing checklist for trips and recurring activities
- [ ] IDEA-05 Build a guest welcome screen with approved controls and household instructions
- [ ] IDEA-06 Offer an optional family photo slideshow with per-screen privacy choices
- [ ] IDEA-07 Track energy and water trends when compatible metering is available
- [ ] IDEA-08 Show a local service status page with troubleshooting steps and redacted diagnostics
- [ ] IDEA-09 Support multilingual labels and preferred units per family member
- [ ] IDEA-10 Provide a read-only household summary during server maintenance

<a id="prod"></a>

## Product readiness for additional households

- [ ] PROD-01 Build a clean first-run setup with household-specific settings and no private defaults.
- [ ] PROD-02 Add scoped identifiers and verify denial across two synthetic households before shared persistence.
- [ ] PROD-03 Test fresh installation without UniFi, a floor plan or a cloud account.
- [ ] PROD-04 Package independent installations with signed releases, upgrade checks and rollback.
- [ ] PROD-05 Test portable household export, restore, deletion and redacted support diagnostics.
- [ ] PROD-06 Review privacy, licenses, branding and distribution before external release.
- [ ] PROD-07 Complete physical Pi 5 acceptance in STANDARDS.md and record results.
- [ ] PROD-08 Require a separate isolation review before offering shared hosting.
- [ ] PROD-09 Before offering optional hosting, validate stateless service boundaries, storage and background jobs, and how a household host connects to LAN-only devices.
