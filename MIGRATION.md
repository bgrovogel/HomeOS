# Migration tracker

The working Node dashboard remains authoritative. Move one existing behavior at a time into the .NET and Angular application. Do not begin new feature work in [BACKLOG.md](BACKLOG.md) until the migration and cutover are verified. Follow [the engineering standard](STANDARDS.md).

For each slice record the source behavior, write and run a failing test, implement the minimum behavior, refactor and run both suites. Use sanitized fixtures. Record evidence and check off completed outcomes. Verify the private remote and inspect CI. Preserve user edits and stop before any live data conversion, account link or cutover needing owner involvement.

## Foundation

- [x] MIG-01 Angular standalone preview, strict templates, .NET 11 and locked CI. See 0fd2039.
- [x] MIG-02 NUnit with AAA, domain boundary check, coverage and mutation gates, simulated Pi viewport checks. See 0fd2039.

- [x] HOST-01 Explicit Development, Local, Hybrid and Cloud capabilities. Verified restart durability and database isolation for Local and Hybrid. Cloud offers stateless calculations only. See ENGINEERING.md for limitations.

- [x] QA-01 Document HomeOS conventions, enforce production XML docs, and verify the shared Playwright fixture and preview framing policy.
- [x] QA-02 Added generated OpenAPI and Swagger UI for the isolated Development preview. Tests verify the calendar contract includes C# XML documentation and both routes are disabled in Cloud and Production.
- [x] QA-03a Added Roslyn constraint-model test with passing and failing syntax fixtures and enabled the NSubstitute analyzer.
- [x] QA-03b Playwright assertions include failure messages. The TypeScript source check reports missing messages by file and line and tests aliased helpers.
- [x] QA-03c IDE0008 requires explicit C# local types when the initializer does not show the type. Verified that the existing declarations failed first, then applied the Roslyn code fix.
- [x] QA-03d Roslyn enforces one C# type per named file and rejects nested production types, with an exception for related contracts. Split existing declarations without changing namespaces.
- [x] QA-03e Require failure messages in NUnit constraint assertions. Added specific failure messages to the existing tests and verified the source gate fails when a message is absent.
- [x] QA-03f Group adjacent independent NUnit assertions in multiple-assert scopes. The Roslyn check respects fail-fast prerequisites and verifies scoped and unscoped samples.
- [x] QA-03g Enforce descriptive identifiers in C# and TypeScript. Renamed short locals, parameters and lambdas, with a short allowlist for established terms and discards.
- [x] QA-07 Require JSDoc on public Angular component and service members. Documented the calendar component APIs and scoped template-only members as protected.
- [x] QA-04a Every registered dashboard route gets an axe scan and primary-heading check at phone width. Fixed headings for the Calendar and Settings direct links.
- [x] QA-04b Angular build enforces initial, individual script and component stylesheet budgets. Verified an intentionally undersized script budget fails the production build.
- [x] QA-04c Roslyn checks method size and complexity against 50 lines and 12 paths. Six existing API methods have exact complexity baselines that must fall when simplified.
- [x] QA-04d Check relative Markdown links and anchors, required README files, the generated repository map and the pull request checklist in Verify.ps1.
- [x] QA-04e Enforce documented C# and TypeScript suppressions, structured C# log templates and an allowlist of log fields. Verified using accepted and rejected source samples.
- [x] QA-04f Check C# project references and Core imports, and enforce relative import boundaries between Angular Core, shared code and feature folders. Verified with allowed and rejected source samples.
- [x] QA-04g Validate pinned source citations and report moved code, missing pins and ambiguous references. The Swagger guard now has a checked source citation.

- [x] QA-06 Added a root agent entry point, README discovery and common agent pointers. Verified that the documentation gate checks these paths.
- [x] QA-05 API request counts, durations and structured outcome logs use fixed route templates, method and status. Integration tests verify the metrics and exclude private query data from captured logs.
Apply feature-level diagnostics as each migration slice lands. The diagnostics viewer, retention and household usage analytics belong to the [operations backlog](BACKLOG.md#ops).

## Calendar parity

- [x] MIG-03 Port Household.html repeatsOn to Core. Seventeen cases failed before implementation. Nineteen now pass including fallback cases. The full suite detected 27 of 27 Core mutations. This rule is not yet connected to the UI.
- [x] MIG-04 Port eventsFor to DailyAgenda. Five tests failed first, then passed with owner filtering, exceptions, stable IDs, read-only imports and time/title ordering. All 42 Core mutations detected. Profile filtering remains presentation only.
- [x] MIG-05 Added GET /api/v1/calendar/agenda with day, optional days (1–42) and optional owner. Synthetic dates span 2028-02-28 through 2028-03-01. Ten API and three client cases failed first. The strict parser and Playwright comparison with legacy eventsFor passed for four profile filters. Full local gates passed with 45 NUnit, 12 Vitest and 5 browser cases.
- [x] MIG-06 Angular preview now supports day/week/month, Sunday/Monday start, month-end clamping, colored profile filters and local preference recovery on synthetic data. Twelve date tests failed first, then passed in three time zones. Keyboard, touch, retry and persistence tested in Chrome. Full local gates passed with 45 NUnit, 24 Vitest, 7 browser cases and 42 Core mutations.
- [x] MIG-07 Angular editor and process-local API for create, edit, delete, series changes and single exceptions. Nine API cases and a browser workflow failed before implementation. Verified read-only imports, detached events, invalid changes and stale-version rejection. Passed 55 NUnit, 25 Vitest and 8 browser cases. Preview changes reset on restart.
- [x] MIG-08a Offline ICS import and shared Family ownership with scheduled refresh and stale warnings. Five red tests, a failing clock test and a browser regression now pass. Verified DST, all-day events, exclusions, shifted and cancelled instances, stale retention and recovery. See ENGINEERING.md.
- [x] MIG-08b Linked ICS calendars by owner with read-only filtering, removal and refresh. Verified simulated Google, Apple and Outlook links, mocked provider restart, protected URLs and cross-household isolation. Local gates passed with 78 NUnit, 25 Vitest and 13 browser tests. Live providers remain unverified.

## Remaining parity and rollout

- [x] MIG-09a SQLite version 1, known-schema adoption, pre-upgrade backup, integrity check and separate-file recovery. Verified using synthetic data with 84 NUnit, 25 Vitest and 13 browser tests.
- [x] MIG-09b Added household-scoped section staging in schema version 2. Verified synthetic source preservation, transaction rollback, duplicate imports and conflicting writes. This stages the original records without activating them.
- [x] MIG-09c Staged household names and typed calendar conversion verified through SQLite, ASP.NET and Angular using synthetic fixtures. Invalid source events fail before publishing the database. Local gates passed with 111 NUnit, 25 Vitest and 15 Playwright tests. Remaining modules must consume and validate their staged sections during MIG-10 through MIG-17. Reconcile totals before live rehearsal.
- [x] MIG-10a Angular preview supports keyboard and touch panel ordering per browser. Draft preservation and reload verified. Local checks passed with 111 NUnit, 25 Vitest, 16 Playwright and 42 killed mutations.
- [x] MIG-10b Added light and dark themes and per-panel compact and full widths in Display settings. Preferences are stored per browser profile. Tested reload, browser isolation, blocked storage and narrow-screen accessibility.
- [x] MIG-10c Added hash navigation for Overview, Calendar, Import preview and Settings. Verified direct links, browser history and draft preservation with 19 browser tests and full local gates.
- [x] MIG-10d Toggle overview panel visibility and reset panel layout per screen. Navigation remains available for hidden overview panels. Verified persistence, restoration and theme independence.
- [x] MIG-10e Persist kiosk display scale and panel spacing per browser. Verified selected values after reload, layout reset and phone overflow at 125 percent.
- [x] MIG-10f Navigation order is editable and resettable per browser. Verified direct-link state, persistence and isolation.
- [x] MIG-10 Common dashboard layout and navigation controls migrated. Add widget-specific styling, sizing and layout parity as remaining modules introduce their panels.
- [x] MIG-11a Stage legacy profile color overrides with their existing profile identifiers. Accept the legacy color array and retain support for previously accepted object snapshots.
- [x] MIG-11b Add household-scoped profile listing and creation with stable IDs, reserved-name validation and calendar owner updates. Verified API persistence across restart and household isolation.
- [x] MIG-11c Add a Profiles screen for listing and creating profiles. New names become available to the calendar and appointment editor during the same session.
- [x] MIG-11d Save, retrieve and clear profile photos by stable ID. The API accepts bounded JPEG data, sends private photos with no-store, and rejects unsupported or malformed inputs.
- [x] MIG-11e Upload, crop and remove profile photos in Angular. Verified a synthetic PNG becomes a 160 pixel square JPEG, survives reload and can be cleared without removing the profile.
- [x] MIG-11f Rename and remove profiles by stable ID through the API. Ownership transfers atomically in saved appointments, linked-calendar metadata and staged chores and reward history. Verified Family protection and reassigned cached occurrences.
- [x] MIG-11g Rename and remove profiles from Angular. Verified keyboard-accessible editing, explicit removal confirmation, calendar refresh and preserving an appointment under Family.
- [x] MIG-11h Read staged chore schedules and completion state through the API. Verified leap-day recurrence, Family visibility, owner filters and same-day completion.
- [x] MIG-11i Show the chore schedule and completion state by date and profile in Angular. Verified empty, failed and recovered requests and route accessibility.
- [x] MIG-11j Complete a scheduled chore through the API, with atomic points recording, duplicate request protection and future-date validation.
- [x] MIG-11k Complete due chores from the Angular schedule and refresh the status for the selected date.
- [x] MIG-11l Add, edit and remove chores through the API. Verified stable IDs, no accidental recreation after removal, and preservation of earned points.
- [x] MIG-11m Add a dashboard chore library with create, edit and confirmed removal controls. The schedule refreshes after a write.
- [x] MIG-11n Undo a chore completion from the dashboard. Preserve spent points and verify the occurrence can be reopened without losing unrelated ledger entries.
- [x] MIG-11o Add the rewards API, including catalog edits, balances, concurrent redemption protection, and refunding the price originally paid.
- [x] MIG-11p Add Rewards to Angular with profiles, editing, redemption and points history. Verified a real browser redemption and refund.
- [x] MIG-11q Add independently configurable chore and points overview cards. Verify live summary values from synthetic fixtures and persisted order.
- [x] MIG-11 Profiles, chores, rewards and their overview cards migrated. Grocery, meal, camera and device cards follow their owning modules.
- [x] MIG-12 Port the shared grocery list, bulk paste, editing, hide and clear checked items, undo and redo, and the grocery overview card. Verified durable writes and cross-screen version checks. Grocery API tests rejected a stale screen and duplicate names. Browser tests covered bulk paste, rename, hide, clear, undo, redo, and a draft kept after another screen saved. The latest full local gate passed with 227 NUnit, 49 Vitest and 44 Playwright tests. Core coverage was 99.18% line and 94.66% branch. API coverage was 98.20% line and 86.28% branch. Core mutation score was 83.85%. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host.
- [x] MIG-13 Port recipes, images, portions, favorites, meal planning and shopping review. Portion scaling matches the legacy cookbook, including the rice recipe at six servings. Non-ASCII digits and non-finite quantities stay unscaled text, so shopping review and scaling preview keep loading. Recipe names are unique regardless of case. The 1.8 MB cookbook limit applies with or without a photo, and a cookbook upload above 2 MB is refused. Scaling preview checks its input size and does not take the household write lock. Suggestions prefer an unplanned favorite. Shopping review counts identical lines once. A stale grocery revision rolls the dinner back. Playwright retries stay at 0, and the dinner browser test waits for the saved serving count before reload. Screenshots: [groceries](docs/mig-13-grocery-list.png) and [meals](docs/mig-13-meals.png). Evidence is the same full local gate run recorded for MIG-12.
- [ ] MIG-14 Port typed commands, local speech, timers and action review. Ask HomeOS in the dashboard header ports the legacy grammar from commands.js: timers, grocery additions, and scheduling or moving appointments, plus a new refusal for device phrases. The API interprets each command without writing household data. Grocery additions use the current list version. A proposed appointment is saved only after review, and a move carries the appointment version, so a newer change on another screen is rejected. Moving still needs exactly one non-repeating local appointment without an end time. Timers keep absolute deadlines in browser storage and chime through Web Audio. Speech uses the browser Web Speech API only when it reports on-device US English recognition, and otherwise falls back to typing. A spoken grocery addition waits for Run as before. Tests mock the recognizer. No schema change, so the schema stays at version 2. Red first: 58 new NUnit cases and the type-file convention failed against a stub, both new Vitest files failed to load, and all 5 new Playwright tests failed on the unchanged base. Three unclear-destination cases then moved into their own test to match the legacy order. The full local gate passed with 304 NUnit, 65 Vitest and 49 Playwright tests. Core coverage was 98.07% line and 95.80% branch. API coverage was 98.27% line and 86.75% branch. Core mutation score was 85.64%. The initial bundle was 241.97 kB. Screenshots use synthetic data: [review](docs/mig-14-assistant-review.png) and [phone timer](docs/mig-14-assistant-phone.png). The legacy npm test stops at the Windows DPAPI check in ha-auth.test.mjs on this Linux host, as it does on the unchanged base. The remaining legacy unit, mutation and browser steps passed when run separately. Pending: Windows CI, Sentinel review and Brandon's approval. Speech choice D7 still needs Brandon's decision.
- [ ] MIG-15 Port HA account linking, entity summaries, device favorites and error states using mocks.
- [ ] MIG-16 Port camera tiles, stream lifecycle, fallback and live viewer with synthetic media.
- [ ] MIG-17 Port 3D scene, walkthrough, guided views and simulated controls. Retain asset licenses. Use the [private 3D reference](docs/HOUSE-3D.md) for the listing photos and bedroom dimensions, and compare them with the survey and later owner measurements.
- [ ] MIG-18 Verify clean install, startup, diagnostics, offline recovery, physical Pi behavior and feature-by-feature comparisons. Rehearse data migration on an isolated copy with permission.
- [ ] MIG-19 Obtain owner approval for live backup, conversion and cutover. Verify recovery and retain rollback path before retiring legacy entry points.
