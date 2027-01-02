# Migration tracker

The working Node dashboard remains authoritative. Move one existing behavior at a time into the .NET and Angular application. Do not begin new feature work in [BACKLOG.md](BACKLOG.md) until the migration and cutover are verified. Follow [the engineering standard](STANDARDS.md). The owner directed the UI overhaul tracked as UI-13 onward; that work proceeds beside the remaining migration items.

## UI overhaul

UI-13 through UI-19 merged with passing Windows checks. The local results below describe each author’s environment at implementation time. Issue #111 tracks the remaining 2D label defect separately. Hardware checks and cutover still belong to MIG-18 and MIG-19.

- [x] UI-13 Tokens foundation and ThemeService with built-in Soft Violet ([issue #88](https://github.com/bgrovogel/HomeOS/issues/88)). Soft Violet light and dark `--hos-*` tokens ship in the global stylesheet, with a legacy variable shim so unmigrated screens keep working. Theme mode is `system`, `light` or `dark` and defaults to the OS. The first-paint boot script is cache-only and ignores a stale local date. Plus Jakarta Sans, Figtree and a Lucide starter icon set are vendored with OFL-1.1 and ISC licenses. Red first: the resolver tests failed to load, and six convention tests failed against the previous hex palette and missing theme layer. Local Linux verification: Verify.ps1 passed with 636 NUnit, 171 Vitest and 100 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 271.48 kB (main.js 248.68 kB, styles.css 22.81 kB). Global CSS grew from 6,494 bytes to 22,807 bytes. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #89 merged with passing CI.
- [x] UI-14 Shared UI primitives and Direction D app shell ([issue #92](https://github.com/bgrovogel/HomeOS/issues/92)). Adds `web/src/shared/ui` primitives and a Direction D AppShell with the documented phone (under 900 px), wall (900–1399 px) and desktop (1400+ px) layouts, a persistent home-control strip, quick add and a This display account block. Every existing route stays reachable. Skip to content keeps the current route and focuses `#dashboard-main`. Shell dialogs and the phone This display control meet 44 px touch targets. Dark-mode axe scans seed `{ mode: "dark" }` and confirm the resolved theme. Red first: `shell.test.ts` and `ui-primitives.test.ts` failed to load the missing shared modules, then the display-account tests failed to load `display-account.ts`. The skip-link Playwright test failed on `#dashboard-main`, the phone This display control measured 29 px, and the dark axe scan stayed on `data-theme="light"` before those fixes. Local Linux verification: Verify.ps1 passed with 636 NUnit, 201 Vitest and 135 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 206.94 kB (main.js 185.78 kB, styles.css 21.16 kB). Global CSS stayed 21,159 bytes. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #95 merged with passing CI.
- [x] UI-15 Migrate Overview (Today) and Calendar to Direction D Soft Violet ([issue #98](https://github.com/bgrovogel/HomeOS/issues/98)). Overview uses the Today heading and Soft Violet cards. Calendar uses person filter chips, Go to date, week columns and `--hos-person-*` slot colours with no profile names in CSS. The Overview camera widget, panel layout controls and calendar editor flows stay in place. Import preview stays reachable from its Overview switch and `#import`, and is hidden on Overview by default so it no longer leads the family dashboard. Phone Month view uses a readable single-column list; wall and desktop keep the seven-column grid. Red first: seven of eight `overview-calendar.test.ts` cases failed, including a missing `personSlotFor` export, raw calendar colours and the previous Your home heading. The phone Month Playwright check then failed because the 430 px grid still had seven columns. Local Linux verification: Verify.ps1 passed with 636 NUnit, 209 Vitest and 147 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 206.97 kB (main.js 185.74 kB, styles.css 21.23 kB). Global CSS stayed 21,231 bytes. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #99 merged with passing CI.
- [x] UI-16 Migrate Chores and Rewards to Direction D Soft Violet ([issue #100](https://github.com/bgrovogel/HomeOS/issues/100)). Chores uses a Soft Violet header, person-slot filter chips and per-person cards with progress, completion toggles, undo and the chore library. Rewards uses profile pills, a catalog and points history. Both use shared primitives and `--hos-person-*` tokens, with no profile names or raw colours in the migrated stylesheets. Existing date, completion, library, redemption and refund journeys stay in place. Phone layouts stack in one column; wall and desktop keep multiple columns. Red first: three of seven `chores-rewards.test.ts` cases failed because the stylesheets lacked person-slot tokens and the templates lacked shared cards, avatars and dialogs. Eight of eleven new Playwright cases failed on the previous screens, including missing person chips, person cards and editor dialogs. Local Linux verification: Verify.ps1 passed with 636 NUnit, 216 Vitest and 158 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 206.68 kB (main.js 185.45 kB, styles.css 21.23 kB). Global CSS stayed 21,231 bytes. Chores CSS is 4,712 bytes, the chore editor 1,055 bytes and Rewards CSS 4,042 bytes. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #101 merged with passing CI.
- [x] UI-17 Migrate Meals and Lists to Direction D Soft Violet ([issue #103](https://github.com/bgrovogel/HomeOS/issues/103)). Meals uses a Soft Violet header, a week-plan card beside plan dinner and shopping review, and recipe dialogs. Lists uses the Groceries & lists heading, a tinted shared-list card, an inline add row and action pills. Dinner scaling, shopping review, recipe editing and grocery undo stay in place. Meals and lists have no profile owners, so person-slot colours are unused and the stylesheets name no profiles. Phone layouts stack in one column. Red first: all six `meals-lists.test.ts` cases failed, including legacy meal variables, missing Soft Violet tokens and the meals stylesheet still on the legacy-variable allowlist. All nine new Playwright cases failed on the previous screens, including the missing week planner, the Groceries & lists heading and the recipe and grocery dialogs. Local Linux verification: Verify.ps1 passed with 636 NUnit, 222 Vitest and 167 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 206.68 kB (main.js 185.45 kB, styles.css 21.23 kB). Global CSS stayed 21.23 kB. Meals CSS is 2,817 bytes and Lists CSS is 2,612 bytes. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #105 merged with passing CI.
- [x] UI-18 Migrate Devices to Direction D Soft Violet ([issue #104](https://github.com/bgrovogel/HomeOS/issues/104)). Devices uses a Soft Violet heading, shared cards, chips, fields and status messages. Search, category select, category chips, Favorites, Unavailable, Show more, per-entity stars, Overview Device states and Device favorites cards, connection-method text, Manage connection and the read-only explanation stay in place. Unavailable entities keep a dashed treatment. Stale sync shows Try again and Open Settings. Overview Open devices links meet 44 px. Phone 430×932 stacks entity cards in one column. Red first: six of seven `devices-ui.test.ts` cases failed, including the missing Devices heading, shared cards and dedicated stylesheets. All ten new Playwright cases failed on the previous Device states screen. Local Linux verification: Verify.ps1 restored, built and ran 636 NUnit, 223 Vitest, coverage, mutation and web checks. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.63%. Initial bundle was 206.68 kB (main.js 185.45 kB, styles.css 21.23 kB). Devices CSS is 3,990 bytes, device summary 1,084 bytes and Home Assistant Settings 1,157 bytes. The Playwright stage then failed nine 3D house WebGL cases; the same house failures reproduced on unmodified main `2623f0c` on this Linux host. Devices, accessibility and existing device journeys passed. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #106 merged with passing CI.
- [x] UI-19 Migrate House and Cameras to Direction D Soft Violet ([issue #107](https://github.com/bgrovogel/HomeOS/issues/107)). House uses a House view card, room control and whole-home panels, and Cameras uses Soft Violet tiles plus a wide viewer dialog. The three.js scene, simulated controls, 2D plan fallback, snapshot refresh, inline watch controls, two-stream limit and Arrange cameras stay in place. The House heading and `data-ready="true"` signal render before WebGL finishes. The dark House axe scan waits for that signal and still covers the whole page. House and cameras have no profile owners, so person-slot colours are unused. Demo camera PNGs are regenerated locally and marked binary so Git no longer strips their signature. Red first: all seven `house-cameras.test.ts` cases failed, including raw house colours, missing Soft Violet tokens and the migrated stylesheets still on the legacy allowlists. Eleven of fourteen original Playwright cases failed on the previous screens, including the missing House view card, camera grid and ready signal. The dark House axe scan then failed because `data-house-ready` was absent. Local Linux verification: Verify.ps1 passed with 636 NUnit, 229 Vitest and 190 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 97.98% line and 86.36% branch. Core mutation score was 89.26%. Initial bundle was 206.52 kB (main.js 185.29 kB, styles.css 21.23 kB). House CSS is 5,367 bytes, camera wall CSS 1,956 bytes and local camera layout CSS 2,422 bytes. A later polish pass labelled Brightness with the current percentage, stacked the right-column cards, kept the view toolbar above the fold, added camera status chips and a simulated offline tile, and used three camera columns at 1600 px. Label collision avoidance that needs scene geometry is left as a follow-up; chrome-side CSS offsets nudge Primary, Foyer, Bedroom 2 and Bedroom 3. Unmodified `bf6e202` also failed WebGL house cases on this Linux host; the House tests added or changed here use the 2D-plan path, the ready signal, or a longer wait for WebGL labels. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. PR #109 merged with passing CI. The 2D plan label overlap remains tracked separately in #111.

For each slice record the source behavior, write and run a failing test, implement the minimum behavior, refactor and run both suites. Use sanitized fixtures. Record evidence and check off completed outcomes. Verify the public changes contain synthetic fixtures and inspect CI. Preserve user edits and stop before any live data conversion, account link or cutover needing owner involvement.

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
- [x] MIG-13 Port recipes, images, portions, favorites, meal planning and shopping review. Portion scaling matches the legacy cookbook, including the rice recipe at six servings. Non-ASCII digits and non-finite quantities stay unscaled text, so shopping review and scaling preview keep loading. Recipe names are unique regardless of case. The 1.8 MB cookbook limit applies with or without a photo, and a cookbook upload above 2 MB is refused. Scaling preview checks its input size and does not take the household write lock. Suggestions prefer an unplanned favorite. Shopping review counts identical lines once. A stale grocery revision rolls the dinner back. Playwright retries stay at 0, and the dinner browser test waits for the saved serving count before reload. Screenshots: [groceries](docs/mig-13-grocery-list.png) and [meals](docs/mig-13-meals.png). Evidence is the same full local gate run recorded for MIG-12. Follow-up under QA-01: changing the planned serving count cancels the older scale request, and the preview ignores superseded responses. An isolated browser regression verified the cancellation and current quantity after main CI reported a stale ingredient preview. The Windows legacy suite and Verify.ps1 passed with 634 NUnit results (two Windows symlink skips), 151 Vitest tests, 94 Playwright tests, and 93.70 percent Core mutation. Sentinel signed off.
- [x] MIG-14 Port typed commands, local speech, timers and action review. Ask HomeOS in the dashboard header ports the legacy grammar from commands.js: timers, grocery additions, and scheduling or moving appointments, plus a new refusal for device phrases. The API interprets each command without writing household data. Grocery additions use the current list version. A proposed appointment is saved only after review, and a move carries the appointment version, so a newer change on another screen is rejected. Moving still needs exactly one non-repeating local appointment without an end time. Timers keep absolute deadlines in browser storage and chime through Web Audio. Speech uses the browser Web Speech API only when it reports on-device US English recognition, and otherwise falls back to typing. A spoken grocery addition waits for Run as before. Tests mock the recognizer. No schema change, so the schema stays at version 2. Red first: 58 new NUnit cases and the type-file convention failed against a stub, both new Vitest files failed to load, and all 5 new Playwright tests failed on the unchanged base. Three unclear-destination cases then moved into their own test to match the legacy order. The full local gate passed with 304 NUnit, 65 Vitest and 49 Playwright tests. Core coverage was 98.07% line and 95.80% branch. API coverage was 98.27% line and 86.75% branch. Core mutation score was 85.64%. The initial bundle was 241.97 kB. Screenshots use synthetic data: [review](docs/mig-14-assistant-review.png) and [phone timer](docs/mig-14-assistant-phone.png). The legacy npm test stops at the Windows DPAPI check in ha-auth.test.mjs on this Linux host, as it does on the unchanged base. The remaining legacy unit, mutation and browser steps passed when run separately. [PR #29](https://github.com/bgrovogel/HomeOS/pull/29) was merged by @bgrovogel at 49052f3 after Windows CI passed on head fb075fc5; CI also passed on the merge commit. It subsequently received an [independent Sentinel review](https://github.com/bgrovogel/HomeOS/pull/29#pullrequestreview-6322720515) with no blocking findings. The five focused Playwright tests also passed on the Windows migration baseline at 746fd32. Those checks simulate browser recognition and microphone permission. The first-release speech baseline is on-device browser recognition with typing as the fallback, as described in [Project decisions](docs/PROJECT-DECISIONS.md#recommended-integration-defaults). The owner approved closing the software migration after [PR #72](https://github.com/bgrovogel/HomeOS/pull/72). Physical Pi 5 microphone recognition and timer audio remain unverified and will be checked under MIG-18.
- [ ] MIG-15 Port HA account linking, entity summaries, device favorites and error states using mocks. Core groups and formats Home Assistant states like the legacy summarize() on a synthetic parity fixture, except that the household-specific printer rule is dropped. The API links an account through OAuth against a fake Home Assistant, and also accepts a manual long-lived token. Tokens are encrypted with Data Protection (purpose HomeOS.HA.v1, scoped by household) in the homeAssistant section, and they never reach the browser or logs. A changed server never receives the refresh token, and keys that cannot be decrypted show stale. The 30-second refresh keeps the last states when a read fails. Angular adds the Settings card with legacy wording, a Devices page (search, categories, Favorites and Unavailable filters, Show more), and Overview cards for device states, favorites and weather. Favorites keep the legacy group, name and camera key in browser storage. After the Sentinel review fixes and the base sync, the full local gate passed with 584 NUnit, 95 Vitest and 56 Playwright tests. Core coverage was 98.47% line and 96.25% branch. API coverage was 98.29% line and 87.76% branch. Core mutation score was 89.26%. Review fixes: access token lifetimes outside 0 to 24 hours are refused instead of overflowing, disconnect scrubs saved ciphertext, forgets the cached access token and uses the provider revocation endpoint with compatibility fallback for older servers. If revocation fails, local disconnect completes and logs a status code without the token or address. Pending sign-ins are capped at 16, metadata and link-local Home Assistant targets are refused (documented in the API README), and every Home Assistant route is covered by the host and origin guard tests. Nav link spacing is slightly tighter, so the Devices link keeps the kiosk header on one line at 1024x600. A manual smoke against the isolated test Home Assistant summarized 93 of its states with no token in responses, logs or the database. The Windows DPAPI check in ha-auth.test.mjs is pending on this Linux host. The baseline passed Windows CI after PR #28 and independent review. The Settings account form accepts an HTTPS provider address or a same-computer HTTP address, keeps that origin bound to the encrypted refresh token, and preserves the configured-server shortcut. For new or replacement manual links, HomeOS now requires explicit confirmation in Settings before sending a token over HTTP to another computer. HTTPS and same-computer links need no confirmation. Saved connections continue to refresh as configured. Settings and Devices show account versus manual token connection status separately from sync health. The Devices view includes a shortcut to manage the connection and explains that device states are read-only there. Windows regression coverage confirms a rejected manual request makes no outbound request and preserves connection state, and Playwright verifies rejection and opt-in in Settings. Full Home Assistant parity still needs the remaining decisions in issue #55 and an authorized real-provider rehearsal. Camera viewing, camera tiles and saved device order follow in MIG-16. Screenshots: [linking](docs/mig-15-home-assistant-linking.png), [devices](docs/mig-15-devices.png), [stale devices](docs/mig-15-devices-stale.png), [sync failed](docs/mig-15-sync-failed.png) and [overview](docs/mig-15-overview-devices.png). Owner decisions on issue #55: new manual token links are refused unless the server sets HomeOS__HomeAssistant__AllowManualToken, and the Settings form is hidden otherwise. Saved links keep working. Device summaries now carry an opaque identifier in place of camera entity IDs, favorites follow that identifier so they survive renames, and existing stars move over on the next refresh. A camera without a friendly name shows as Unnamed camera. Old stars on unnamed cameras cannot be matched, and a star on one of two cameras that share a name moves to both, or to the one present.
- [x] MIG-16 Port camera tiles, stream lifecycle, fallback and live viewer with synthetic media. The Development preview now has a [synthetic wall](web/src/features/cameras/README.md) with snapshot tiles, a single active player, retry, and fallback. Six scoped browser checks verify playback, focus, deadline fallback, retry, teardown, and profile isolation. The local Windows gate passed with 601 NUnit tests (two symlink checks skipped), 151 Vitest tests, 77 Playwright tests, and a 93.70% Core mutation score. Live household feeds remain part of issue #9 and the MIG-18 rehearsal. They depend on paired-device authorization, opaque camera keys, and app-managed connection settings.
- [x] MIG-17 Port 3D scene, walkthrough, guided views and simulated controls. Retain asset licenses. Use the [private 3D reference](docs/HOUSE-3D.md) for the listing photos and bedroom dimensions, and compare them with the survey and later owner measurements. In review: the Angular `#house` route ports the legacy Providence.html scene, overview, top view, orbit, zoom, rotation, room labels, floor picking, automatic tour, five guided interior views with keyboard and touch, room light and brightness, shades, fan, garage, Day, Evening and All lights off scenes and the thermostat. Every control is simulated: a source check keeps fetch, XHR, WebSocket, EventSource, beacons and HttpClient out of the feature, and a browser test fails on any API, cross-origin or WebSocket request across every control. Both checks failed first against a temporary fetch probe. The public room layout and finishes are fictional. Installation-specific source materials are stored in the [local references](docs/LOCAL-REFERENCES.md). Three.js stays r160 under the MIT license in THREE-LICENSE.txt and the build's third-party notice, and loads only on this route in lazy chunks of 24.66 kB for the scene, 121.73 kB for the shared Three.js core, 152.82 kB for shaders and 192.42 kB for the renderer. The scene draws only while something changes. A 2D plan replaces the scene when WebGL is unavailable or on request, with at least 4.5:1 room-name contrast and 12 pixel text on a phone. Reduced motion, including a live setting change, stops camera easing, the tour drift and the fan. Profiles, chores, rewards and groceries now load on demand, which brings main.js to 206.78 kB. Model tests failed first because the module was missing, the first seven browser cases failed before the route existed, and the idle-render, contrast, live reduced-motion and label tab-order tests each failed before their fix. The first Windows CI run timed out in two 3D tests while the scene redrew every frame under software WebGL. The final local Verify.ps1 on Linux, with PowerShell 7.7.1 and an npm.cmd shim, passed with 304 NUnit, 121 Vitest and 63 Playwright tests. Core coverage was 98.07% line and 95.80% branch, API coverage 98.27% line and 86.75% branch, and the Core mutation score 85.64%. Vitest coverage of the measured client files was 100% line and 99.06% branch; house.ts and house-scene.ts are covered by Playwright only. The Windows DPAPI check in ha-auth.test.mjs is still pending on this Linux host. Merged in PR #28 with owner approval and independent re-review. The one-commit baseline `35c29c6` passed Windows CI. Physical Pi testing remains under MIG-18.
- [ ] MIG-18 Verify clean install, startup, diagnostics, offline recovery, physical Pi behavior and feature-by-feature comparisons. Windows evidence on baseline `35c29c6`: a clean isolated install built and published, the Development pilot passed 15 diagnostic checks with no failures, and both processes stopped. A synthetic household staged to SQLite on the same pilot, started with the Local profile, restored offline to a new database, and returned matching recurring calendar entries and exclusions after restart. Physical Pi behavior, full feature comparisons, and rehearsal using a household copy are pending. The opt-in Local camera pilot can pair one browser in Settings with an expiring one-time code and revoke its session. The Local relay requires a paired cookie and a per-tab proof, and proxies approved Home Assistant cameras with independent HLS playback and snapshot fallback, capped at two concurrent streams. The rollout still needs broader legacy camera comparisons and wall-panel authorization. Run the [Pi 5 voice and timer checks](docs/guides/VERIFY-PI-VOICE-AND-TIMERS.md) on the panel and record microphone, fallback, and chime results.
- [ ] MIG-19 Obtain owner approval for live backup, conversion and cutover. Verify recovery and retain rollback path before retiring legacy entry points.

## Angular setup progress

- MIG-15 and MIG-18 share a Settings entry point for Home Assistant, calendars and profiles. The [Home Assistant guide](docs/guides/CONNECT-HOME-ASSISTANT.md) explains sign-in and manual token setup. Windows Playwright verified direct links, inline help, and calendar changes appearing in the dashboard without reloading. Household credentials and camera gateway verification are separate from these synthetic checks.

- The pilot preserves the dashboard origin through its loopback proxy. A browser-driven regression test verifies that a same-origin request reaches Home Assistant form validation and a request from another site is rejected. The protected camera viewer and the physical panel rehearsal are still tracked separately.

## MIG-18 progress

MIG-18 stays unchecked. This slice covers the parts that do not depend on MIG-15 to MIG-17. The software scope of MIG-14 is closed. The comparison still records checks that require a physical Pi and the decision about legacy browser-local timers. Source behavior: the legacy start path in Start-HomeOS.cmd and server.mjs, recorded row by row in [the feature comparison](docs/FEATURE-COMPARISON.md).

- Added tools/pilot scripts to install a clean isolated pilot from committed source, start the API and web preview on configurable loopback ports, stop only what was started and report diagnostics that are built from fixed fields, with log text withheld by default. See [the pilot guide](ENGINEERING.md#pilot-install-start-and-diagnostics). Twenty-four tests were written first and failed, first because the scripts did not exist and then, after review, because redaction leaked, -OutFile overwrote files and the database backup was missing. They then passed. They run in Verify.ps1.
- The comparison lists 60 legacy features and entry points with owner and status. Unassigned or unknown rows need decisions from Brandon.
- Local verification on Linux, synthetic data only: Verify.ps1 passed with 227 NUnit, 49 Vitest and 44 Playwright tests, and a Core mutation score of 83.85 percent. The pilot scripts ran end to end for Development and Local profiles, including restart durability and a refused busy port.
- Dual playback: two independent feeds were verified on an isolated pilot, with the second feed continuing after the first closed. Local verification passed 630 NUnit cases (two symlink checks skipped), 151 Vitest cases and 87 Playwright cases. The Core mutation score was 93.33 percent. The Angular public documentation check passed after adding the camera input comment and rerunning the remaining gates. Independent Sentinel review signed off.
- Camera tile layout: the Local camera wall saves order and width on each screen, supports drag and keyboard movement, and keeps tiles in one column on narrow screens. The browser regression first reproduced Chromium pausing a moved live video, then verified both video clocks advanced after the fix. Two approved feeds also advanced after reordering and resizing in an isolated household pilot. Independent Sentinel review signed off. Windows verification passed 630 NUnit, 151 Vitest, and 88 Playwright cases. Two NUnit symlink cases were skipped by the test account. Core mutation score was 94.07 percent. The Angular gates passed on rerun after semantic markup and browser assertion messages were corrected.
- Camera thumbnails now load automatically for each idle camera tile and refresh every 5 seconds (15 before CAM-10) while the paired browser tab is visible. The red-first browser regression checks both camera types, verifies the tab proof on the requests, and checks that navigation stops polling. The local pilot displayed all approved thumbnails in a paired Chrome tab. The legacy suite, 630 NUnit tests, 151 Vitest tests, and 89 Playwright tests passed. Two NUnit symlink checks were skipped. Local build verification resumed after a Windows executable lock from an overlapping browser run. Core mutation score was 94.07 percent. Independent Sentinel review reported no blocker.
- The paired Local wall plays continuous JPEG or PNG images on cameras without native HLS. The browser and server share the two-stream limit with HLS. Tests verify a first frame before the provider completes, protected access, cancellation, release and immediate reopen while another HLS stream survives. The isolated household pilot decoded multiple frames on each approved image camera, and the installed paired browser played an image stream. Legacy verification, 634 NUnit tests (two skipped), 151 Vitest tests, 90 Playwright tests, and independent Sentinel review passed. Local verification resumed at the affected gates after fixing source-convention and markup findings. Core mutation score was 92.96 percent.
- The paired camera wall replaces the oldest stream when a third starts. The browser waits for close, retries transient relay conflicts, and returns the replaced tile to its thumbnail. The other stream continues. Red-first browser evidence verifies release order, a transient conflict, successful replacement, and continued playback. The installed paired pilot passed a mixed-mode rehearsal with an image stream replaced by an HLS stream. Independent Sentinel review signed off. Repository verification passed 634 NUnit tests, 151 Vitest tests, and 91 Playwright tests. Two NUnit symlink checks were skipped. Core mutation was 93.70 percent.
- Overview camera widget (G8): a paired screen can pin approved cameras, set the widget position and width, hide it, and select a thumbnail to start the chosen feed on the camera wall. Only pinned previews refresh on Overview. Two Playwright regressions failed first on the baseline and then passed with synthetic camera data, covering persistence, actual desktop width, visibility, focus, proof on playback, and rejection of unpaired media. The legacy suite and Verify.ps1 passed on Windows with 634 NUnit tests (two symlink checks skipped), 151 Vitest tests, 93 Playwright tests, and a 93.33 percent Core mutation score. Sentinel signed off after reconciling the feature comparison summary.
- CAM-02 lets each screen choose how pinned Overview cameras open. Live feed is the default. Snapshot focuses the selected tile with its protected thumbnail and a Watch action. Playwright first failed without the setting, then verified both modes, reload persistence, tile focus and zero stream requests in Snapshot mode. On Windows, the legacy suite and Verify.ps1 passed with 634 NUnit tests (two symlink cases skipped), 151 Vitest tests, 94 Playwright tests, and a 93.70 percent Core mutation score. Sentinel independently signed off. Tests used synthetic camera media.
- CAM-04 (image relay). The paired tile used to cancel its startup timer on the first image and could label the final frame live indefinitely. The synthetic frozen-stream test failed on main before the fix. Each frame now renews the 30-second deadline. On timeout the tile clears the frame, releases playback and requests a labeled snapshot. Retry also works after a failed snapshot. Expired access prompts pairing. The two browser regressions passed three consecutive times. Windows npm test and Verify.ps1 passed with 634 NUnit tests (two symlink cases skipped), 93.33% Core mutation, 237 Vitest tests, 10 theme checks and 213 Playwright tests. HLS recovery follows below.
- CAM-04 (HLS). The synthetic player started successfully, then stopped advancing. The browser regression failed on main because the tile kept its live label. Playback progress now renews the deadline and a stationary clock triggers the existing snapshot and retry flow. The frozen video, tile rearrangement and third camera scenarios each passed three times in Chrome. Windows npm test passed. Verify.ps1 passed through 634 NUnit tests (two symlink skips), 92.96% mutation, 237 Vitest and 10 theme checks. The default browser run failed the appointment conflict and Rewards accessibility checks. Rewards failed again on rerun and four workers exposed Devices failures. All 214 browser tests passed with one worker. See the live verification below.

- Pending CI/Windows: the ha-auth.test.mjs DPAPI check, the pilot scripts and their tests under Windows (the scripts require PowerShell 7), and the first CI run.
### UI-09 Hidden Overview panels

Display settings shows how many Overview panels are hidden. Expand it to
see their names. Use the individual visibility checkboxes to restore one
panel or Show all panels to restore the available set. Panel order, widths
and spacing are preserved. Recovery uses the existing display preferences
and returns keyboard focus to the summary.

The 320 px Playwright regression hides Calendar and Groceries, reloads,
checks for the hidden count, then restores all panels by keyboard. It checks
for overflow, focus, retained compact width and visibility after reloading.

### UI-23 Profiles and Ask HomeOS

Profiles and Ask HomeOS use shared fields and buttons. The global stylesheet
uses semantic theme tokens directly. The theme suite rejects the old colour
exceptions and compatibility variables. The browser regression checks labels,
touch targets and horizontal fit at 320 px. All 264 browser tests passed locally
using synthetic data. Physical wall panel verification remains open.

### UI-22 Settings and Overview controls

The Angular Settings and Overview forms share buttons, labelled fields, spacing and focus tokens. The first-panel choice exposes its pressed state on the native button. Camera pairing, display management and the pinned-camera controls use the same controls. Layout and camera grants retain their storage formats. The settings, grant and camera pin checks failed against the previous UI.

Isolated Chrome at 320, 390 and 1280 CSS pixels showed no horizontal scrolling in Settings. With all three customization panels open, buttons and selectors measured at least 44 px. Phone checks used dark mode and desktop checks used light mode. Physical Pi verification stays open.

### OPS-03 trusted camera displays

The Local camera pairing form defaults to one temporary tab. **Trust this display** approves the current browser profile for the host's permitted cameras. **Remove camera access** deletes that approval. See [operator steps and recovery](web/src/features/cameras/README.md#local-camera-pilot-access). The display feature is loopback-only. OPS-03a covers management from another browser on the host.

#### OPS-03a display management

The Local host now tracks each camera grant in the protected registry. Legacy trusted browsers keep the host's current list on first use. An operator can restrict or revoke a display from another browser without its cookie. The relay checks the current grant on every request, scopes media handles to a grant version and checks image authorization between frames. General household permissions and LAN rollout remain separate work.

Regression checks cover unauthorized changes, stale updates, catalog filtering, alternate relay paths, playback after edits and removal. An isolated Local API with two Chrome profiles and a narrow operator screen retained a camera selection after restart, removed the other browser and verified the surviving profile after a second restart. The running wall browser test checks thumbnail removal on a version change.

The first API test reproduced a one-hour cookie and the browser test lacked a trust option. After the change the restart test advanced time by 15 days, reopened the host without an enrollment code and verified household isolation, proof checks and durable removal. A synthetic persistent Chrome profile survived a browser and API restart, lost its wall in a second tab on removal, and stayed unpaired after another restart. Local npm test and Verify.ps1 passed with 227 Playwright checks. Review found a race when a second tab used an invalid code. A delayed denial test reproduced it. The browser now publishes its grant after acceptance and clears only a matching revoked proof. All seven browser setup checks passed. This exercise covers browser and service restarts on Windows. The physical Pi gate remains open.

### MIG-15 Home Assistant inventory in Settings

Settings → Home Assistant uses the current device feed to show reported states, counts by category and the unavailable total. A favorite opens a name search and Review unavailable opens the availability filter. Both apply to one visit. No new provider calls, identifiers, persistence or permissions. A failed HomeOS read offers a status retry. A provider sync failure labels retained readings and relies on the existing automatic monitor. A successful empty response, disconnected account and unreadable link have separate outcomes.

The first browser checks failed on missing counts and unavailable status. A mixed-case sample also failed the old filter while the Overview total counted it. Regressions cover those cases with synthetic responses, recovery from an initial outage, polling, empty results, account loss and normal navigation after a filtered visit. The hashed build passed touch and overflow checks at 390, 800, 1024 and 1280 CSS pixels and automated accessibility checks on phone and desktop. This verifies the software path. Keep the paired inventory, actual provider outage and physical station rehearsal open.

On Windows, npm.cmd test and ./Verify.ps1 passed locally with 747 .NET tests, 95.49% Core mutation, 288 web unit tests, 37 theme checks and 340 Playwright cases. Windows skipped three symlink tests because this account lacks permission. Angular reported the existing 245.47 kB main bundle against its 220 kB warning threshold. Chrome also verified the initial read failure, retry and automatic recovery on the isolated release build.

### UI-08 Display layout lock

Opt in per browser from Overview or Settings. Dashboard selection, accessibility settings and normal widget use stay available. Layout editors close on lock. Only the preference persists across reloads. Temporary editing ends on manual relock, hiding the page or five idle minutes. Other paired screens keep their own preferences. No change to authorization, sync contracts or household records.

Playwright first failed on the missing Lock layout action. The focused browser tests then passed with synthetic layouts using pointer, keyboard, reload and simulated idle time.

Local Windows verification used npm.cmd test and ./Verify.ps1. The legacy suite, 37 tool checks, 747 .NET tests, 95.49% Core mutation score, 287 client unit tests and 37 theme checks and all 336 browser cases passed. Three Windows symlink tests skipped due to account permissions. The main script was 245.47 kB against the 220 kB warning threshold. The isolated production build passed Chrome touch, keyboard, manual relock and tab isolation with synthetic data. The picker fit four viewport sizes. Axe checked the picker in all three states. Physical wall-panel testing is pending.

### UI-07 Dashboard backup and restore

Choose **Manage dashboards → Layout profile** on Settings or Overview to
select a collection. **Backup and restore → Download backup** saves one
versioned JSON file for all dashboards in that collection. It contains the
active selection, names, widget types and copies, order, visibility, spacing,
sizes, appearance, shortcuts and headings. Keep it private. Anyone with the
file can read the names and custom labels.

Camera pins, calendar filters, device zoom, navigation, profile identity,
pairing rights, sync settings and household records stay out of the file.
When restoring, matching widgets retain this browser's preferences. A paired
screen still needs its own camera access. A backup only covers presentation.

1. Download the current collection before replacing it. Keep the file
   somewhere you can reach if the browser loses its data.
2. Choose a file up to 512 KB. Check the incoming and current dashboards and
   the profile. The preview makes no changes. Cancel to discard it.
3. Finish syncing outstanding edits. Check the replacement box, then choose
   **Restore dashboards**. This replaces the selected collection. A linked
   collection also publishes the restored layout to its other displays.
   A remote revision conflict still needs normal sync resolution.
4. **Undo restore** immediately reverses the replacement in this tab. After
   switching boards or reloading, use the previous file for recovery.

**Display settings → Reset layout** resets only the selected dashboard and
display zoom. It removes duplicates and custom headings from that dashboard.
Use **Undo reset** to reverse it. No backup is required for that one step.

Verify with synthetic data in two test browsers. Check download contents,
profile switches, malformed and oversized files, conflict detection and a
failed browser write. Confirm that cancel leaves the current layout intact,
then restore, reload and compare widget order. A web rollback uses the
preceding bundle. Dashboard storage and the hub API use their existing format.

Local verification passed with `npm test` and the tools, .NET and mutation
stages of `./Verify.ps1`. The architecture test initially rejected a shortcut
check importing the route list from the app shell. Moved the list to shared
navigation and reran `./Verify.ps1 -Only web`. Results: 747 .NET tests passed,
three Windows link checks skipped, 95.14% mutation score, 287 web unit tests,
37 theme checks and 331 browser tests passed. Chrome passed a synthetic
round trip, reload and Undo at four viewport sizes. The panel passed light
and dark accessibility checks at desktop and phone widths. The repository
owner waived hosted CI for this change through merge. Real household recovery
and physical hardware tests are separate from this synthetic run.

### UI-07 Layout templates and preview

Choose **Overview → Manage dashboards → Layout templates**. The same picker
is available in Settings. Select **Family day**, **Kitchen** or **Kids’ routine**.
Displays with the camera widget can also choose **Home watch**. The preview
shows widget order, width and height. It uses labels without accessing camera
media or reading household records.

Keep the suggested name or type your own. **Create from template** opens a
new dashboard on Overview. A synced profile also shares the new layout with
linked screens. Camera permissions, pins and calendar filters stay local.
**Cancel preview** closes the chooser without saving. The usual 12-dashboard
limit and unique name checks apply. Use **Undo new dashboard** to reverse
creation. Use **Display settings** to reveal any widgets the starter hides.

Verify with synthetic data. Change a size, try a starter and cancel. Confirm
the original width and Undo action. Create a kitchen display, reload and check
the order and sizes against its preview. Switch profiles with a draft open
and verify the name and choice reset. Check linked layouts for a single write
on confirmation and no writes while browsing. A prior browser build opens
the saved layout as an ordinary dashboard and can be redeployed directly.

Local `npm test` passed. The tools, .NET and mutation stages of `./Verify.ps1`
passed with 747 .NET tests, 3 Windows symlink skips and 95.83% mutation score.
After lint flagged a redundant group role, switched to a native fieldset and
reran `./Verify.ps1 -Only web`. All 284 web unit tests, 37 theme checks and
326 browser cases passed. Hosted CI was skipped by owner request through merge.

Local verification used synthetic data. The missing-template tests initially
failed. New stale-tab, storage failure and sync revision cases also reproduced
the draft problems before their fixes. Verified with the focused Vitest and
Playwright suites, then the production Chrome bundle at phone, tablet, wall
and desktop sizes. Keyboard and automated accessibility checks covered both
light and dark. Household data and camera playback are outside these checks.

### UI-07 Dashboard undo

Select **Undo** beside **Edit widgets** on Overview or Settings. The label
shows what will change. Undo once for each edit, up to 20 steps. Typing a
widget heading counts as one edit until focus leaves the field. Show all
panels and Reset layout each take one step. Undo reset also restores the
previous zoom if the display still uses the reset zoom.

History stays in memory in the current tab. Switching dashboards, layout
profiles or sync mode, accepting a new hub layout, or reloading clears it.
The restored layout uses normal saving and sync. Other linked screens see
the result. Current filters, camera access and household records stay separate.
If another tab has written a newer layout, reload before editing again.

To verify, move a widget and change its width. Undo twice and reload to check
the restored position and width. Delete a dashboard, then undo to reopen it.
On two test screens, sync a rename, undo on the original screen and refresh
the other one. Check that accepting an incoming layout clears older history.
Local tests cover keyboard and narrow-screen editing, revision conflicts,
private filters and the history bound. Redeploy the prior web build to roll
back. Both versions use the same saved layout format.

### UI-06 Display and profile layouts

Open **Manage dashboards → Layout profile** on Overview or Settings.
**This display** keeps the existing browser collection. A household profile
starts with its own Overview. Changing the profile selects a dashboard
collection, and the display remembers the last selection. Profiles organize
layouts. Anyone using the paired browser keeps the same household access.

1. Create a dashboard in one profile. Switch back to This display and reload.
   Check both selections separately. Renaming a person retains their layouts.
2. For optional sharing, select the profile, choose **Set up sync** and review
   what will be shared. Choose **Share layouts** to publish the first collection
   or **Use shared layouts** to open the existing one on another display.
   The hub stores dashboard names, headings, layout, spacing and widget styles.
   All paired displays in the household can read and edit the shared version.
   Calendar filters, pins, camera permissions and the active board stay local.
3. Change a heading. Use **Sync now** on another linked display, or allow
   about 15 seconds for polling. Network failures retry in about 30 seconds.
   A linked edit is queued in browser storage before transmission. On a conflict,
   **Use hub version** replaces the local draft. **Pause and return to private**
   retains unsent edits separately. **Resume saved edits** rechecks the revision.
4. **Stop syncing** returns to the original private layouts on that display.
   The shared collection stays on the hub. Removing the household profile
   removes its hub layouts. Browser storage is scoped to the installation,
   paired screen and profile. Clearing site data loses private and pending edits.

Local `npm test` passed. The local `Verify.ps1` checks passed in separate
runs for tools, .NET and web, including 747 .NET tests (3 symlink checks
skipped on Windows), 271 web unit tests, 37 theme checks and 319 browser
tests. A production Chrome smoke check covered desktop and narrow screens,
offline reload, pausing an edit and explicit conflict resolution with synthetic
data. Physical wall-panel testing remains open. The owner requested skipping
hosted CI for this change through merge.

Local regression checks cover profile switching, reload, stale revisions,
two displays, cross-tab disconnect, widget preference isolation, API validation,
household separation, profile rename and removal. Roll back the API and web
bundle together. The earlier app ignores shared layouts and profile-specific
browser keys. The original display collection remains available.

### UI-05 Named dashboards and independent widget copies

On **Overview** or **Settings**, use **Active dashboard** to switch layouts.
Open **Manage dashboards**, enter a unique name and choose **New dashboard**
for the standard widgets or **Copy dashboard** to start with the current
layout. A copy starts with its own settings. To rename the selected dashboard,
enter a new name and choose **Rename dashboard**. Deleting a dashboard requires
confirmation and leaves at least one available.

1. Select **Edit widgets** and choose a source, such as Calendar.
2. Select **Duplicate widget**. The editor selects the new copy. Give it a
   heading so you can tell the widgets apart. The controls keep their original
   names, such as Calendar and Calendar copy 1, even after you change a heading.
3. Use **Display settings** for each widget's size and visibility. Use
   **Panel order** to move it. **Remove copy** asks for confirmation.
   To hide an original, clear its visibility checkbox.
4. Use the calendar period and person controls on each Calendar, or choose
   camera pins and opening mode on each Cameras widget. All copies use the
   same household data. Editing an event changes it for everyone who can see it.

The browser remembers the active dashboard and up to 12 named dashboards
with 24 widgets each, counting hidden widgets. Existing preferences seed
**Overview**. Each dashboard stores its order, spacing, dimensions, visibility
and widget appearance. Display zoom, theme, accessibility and navigation
remain display-wide. **Reset layout** also removes extra widget copies from
the current dashboard and returns display zoom to 100%.

The browser uses local storage. A temporary-storage message means changes
last until reload. If a second tab saved another version, reload the older tab
to see the saved dashboards. See [UI-06](#ui-06-display-and-profile-layouts) for profile layouts and optional sharing.

Local verification covered existing layout preferences, switch and reload,
independent Calendar and camera controls, stale tabs, hidden widgets, blocked
storage, malformed layouts, duplicate names, limits and removal confirmation.
`npm test` and `./Verify.ps1` passed. The local run passed 742 .NET tests
with 3 symlink cases skipped, a 94.79% mutation score, 270 unit tests,
37 theme checks and 316 browser tests. The production smoke check used
a fresh browser and synthetic data. Physical kiosk testing remains open.

To roll back, deploy the previous web bundle. It ignores the dashboards
collection and can still read the original layout keys. Do not clear browser
storage as part of a web rollback.

### UI-04 Widget headings and controls

Open **Settings → Display settings → Widget appearance**. Choose a widget
by its original name. Type a heading of up to 48 characters. Clear it to
restore the built-in title. Pick an icon or select **Automatic** for the default.

**Shortcut** adds a link to a page available on this display. Select **None**
to remove it. **Main action** shows or hides the widget's primary link, the
calendar's event button or the date preview form. For example, hide the event
button on a hallway Calendar widget and add a shortcut to the shopping list.
The full Calendar still lets you add events.

Preferences apply to Overview in this browser. A display only shows shortcuts
to available pages. Hiding a link leaves permissions and pairing help intact.
**Reset widget style** restores that widget's heading, icon, shortcut, action
and appearance without moving or resizing it.

Local verification passed with synthetic data. The four widget control cases
cover reload, per-widget reset, plain text, invalid destinations, phone width,
and a saved Cameras shortcut after a change in host capabilities. The seven
focused controls and appearance checks passed together. The production
preview kept an edited Calendar heading, icon and shortcut across reload.
Root tests passed. Local verification passed 742 .NET tests (3 skipped),
mutation testing at 95.49%, 266 web unit tests, 37 theme checks and all 307
browser checks.

### UI-03 Widget appearance

In Overview or Settings, open **Display settings** and expand **Widget appearance**.
Choose a widget to preview its shape, corners, inner spacing, typeface, color and
density. Inner spacing controls the space around the content. Density changes
the gaps between items. You can style a hidden widget before showing it.

This browser remembers the settings for each widget. **Reset widget style**
keeps its position, size and visibility. **Reset layout** restores all defaults.
If storage is unavailable, changes last until reload.

Local checks passed with synthetic data. The three appearance cases cover
the preview, independent widgets, resets, storage failures, accessibility and
a 320px viewport with enlarged text. The web run passed 266 unit tests,
37 theme checks and 303 browser tests. Root tests passed. The .NET run passed
742 tests with 3 skipped and a 96.18% mutation score.

### UI-02 Overview widget layout

Open **Panel order** on Overview or in Settings. Drag the dotted handle to a
highlighted row, choose a numbered position, or use **First**. On a phone,
hold near the top or bottom of the screen to reach rows beyond the viewport.
Escape, a cancelled touch or releasing outside the list leaves the order intact.
Hidden widgets are labelled and count toward position numbers. Keyboard users
can change a position with the arrow keys and keep focus on the same control.

In **Display settings**, each widget has independent width (Full or Compact),
height (Fit content, Short or Tall) and visibility. Fit content is the default.
Short and Tall use 18rem and 36rem respectively. Overflow scrolls inside the
widget by touch or keyboard. Height limits apply only on Overview. A narrow
screen can make both widths look the same.

The browser saves changes on this display. Existing widths and order carry
forward. Reset layout restores the default order, sizes, spacing, scale and
visibility. The existing temporary-settings notice covers unavailable storage.

[Widget layout checks](web/e2e/widget-layout.spec.ts) exercise position selection,
focus, touch movement, cancellation, edge scrolling, hidden positions, draft
preservation, sizing, reload and reset. Browser checks use synthetic data.
Physical panel checks remain open.

### UI-01 Navigation and page hierarchy

The dashboard uses the configured navigation order on every screen. Each page
has one primary heading, a named main landmark and a matching browser tab.
The phone highlights More when the current page is inside it, then marks the
specific page in the menu. Shell shortcuts follow the destinations the host offers.

| Pages checked | Return path |
| --- | --- |
| Overview | Home destination, with no parent link |
| Calendar, Import preview, Profiles, Chores, Rewards, Groceries and Meals | Back to Overview |
| Devices, Cameras, 3D house and Settings | Back to Overview |
| Connect a calendar, Connect Home Assistant and Devices with access when supported | Back to Settings |

Parent links work on a fresh deep link. Browser Back and Forward follow actual
history. Navigation requests dismissal through the dialog's cancel handler and
moves focus to the destination unless a dialog stays open. A pinned camera
takes focus when its tile loads. If the tile is missing, focus stays on Cameras.
Escape returns focus to the opener. The phone display menu also
handles selecting Appearance settings while already on Settings.

[Route tests](web/e2e/route-navigation.spec.ts) cover the 12 dashboard destinations,
keyboard return links, phone menus, browser history and a limited host. The
[shell tests](web/e2e/shell.spec.ts) and [scale checks](web/e2e/scale-sweep.spec.ts)
cover accessibility and screen sizes. Browser checks use synthetic data.

### UI-12 Data availability

The shell reports a browser disconnect once and clears the notice on reconnect.
HomeOS still tries local reads because Internet access and local hub access can
differ. Visible household panels and the device feed refresh on reconnect.
These are reads only. Recovery never queues or resubmits a household change.

Overview, Calendar, Chores, Rewards, Meals, Groceries and the paired display
list distinguish loading, initial failure, fresh results and stale results.
A successful empty response shows the feature's empty state. Failed background
reads keep the last result with a warning. Retry reads that selection again.
Changing the day or person clears unrelated data. Reload meals and Reload
groceries remain available outside editors. Devices and their Overview cards
label cached snapshots after failed reads. Camera pairing, offline and stream
recovery retain their existing controls.

The isolated browser tests first reproduced an unmarked stale count and
delayed poll failures after recovery. Local checks cover a failed first
request, a successful empty read, same-revision recovery, stale balances,
draft protection, reconnect, retry and avoiding write replay. A narrow-screen
axe check caught the warning tone's text contrast. Warnings now use body text
with a coloured leading border and an explicit message. The owner requested
a hosted CI exception for this pull request only.

### UI-11 Display preferences

Light, Dark and System already followed the saved theme and colour scheme.
UI-11 adds independent display preferences for contrast and motion under
Display settings. Returning either to System restores live device preferences.
High contrast strengthens secondary text and borders in both palettes. Native
forced colours take precedence. Reduced motion also stops the 3D fan and
camera easing while keeping room selection and manual navigation available.

The new browser regressions first failed on missing controls and system
contrast handling. Verification covers restoration before app startup,
reload, theme changes, temporary storage, keyboard controls and the saved
and live WebGL motion settings. The owner requested a hosted CI exception
for this pull request only.

### UI-10 Large text

The isolated Chromium preview exercised all 12 routes at 125% HomeOS display
scale with the root font enlarged to 125%. The seven viewports were 320×720,
390×844, 768×1024, 800×1280, 1024×600, 1280×800 and 1600×1000.
The sweep checks page width, navigation labels on phones and event widths in
Week and Month. Before the fix a read-only event extended beyond its date
and a phone label spilled into its neighbour at 320 px. Calendar now uses
the panel width to decide when to stack dates, and phone labels can wrap.

Root `npm test` and `./Verify.ps1` passed locally. The suite recorded 742
.NET passes and 3 skips, 95.49% mutation score, 266 web unit tests, 37 theme
checks and 272 browser passes. The owner requested a hosted CI exception
for this change only.

These checks use sample data in the browser. Physical Pi testing and
installation-specific content remain separate hardware checks.

### UI-10 camera wall width

The Cameras route uses the full space inside the shell and page padding. The paired Playwright fixture reproduced the old 1456 px wall in 2224 px of usable space at 2560 × 1305. After the change both viewport checks passed, with two columns on desktop and one at 390 × 844, without horizontal scrolling. The [large-text checks](#ui-10-large-text) cover the wider set of screens.

### CAM-10 Live playback delay

The Local video tile now targets the newest full HLS segment, uses shorter provider hold-back for low-latency partial playlists and allows up to 1.1× playback when there is enough buffered video. Three target durations trigger the player's drift correction. The delay is relative to the playlist. It excludes capture, provider and relay delay.

Paused, seeking, waiting and behind-live states replace the live label. A frozen media clock loses the label after four seconds. The existing 30-second fallback still supplies a labeled snapshot. Go live seeks forward to the current sync point, reusing the paired relay when possible. A missing target causes a fresh connection. The two-stream limit, proof checks, image streams and idle previews keep their prior roles.

The regression first observed clip 4 instead of clip 6 (zero-based) on a seven-segment synthetic playlist. It also caught a delayed tile marked live, a repeated playing event incorrectly restoring the live indicator and partial playlist updates resetting stall recovery. Tests use synthetic paired requests and the bundled player. In Chrome, a generated moving test pattern with one-second HLS segments started on the newest complete segment. After a five-second pause, a touch on Go live advanced playback by over four seconds without opening another relay. No test media is stored in the repository.

The real feed check remains open. In an already-paired display, aim a test clock at an approved camera and compare the previewed clock to the current time on the same display. Record only the time difference, startup time and stall count for one and then two active feeds. Repeat after a brief pause and Go live. Compare against the provider viewer and evaluate WebRTC before closing CAM-10. Keep device names, pairing data and recordings private.

Windows local checks passed with npm.cmd test and ./Verify.ps1. The web rerun (./Verify.ps1 -Only web) passed 288 unit, 37 theme and 343 browser checks after a naming violation and a nonconfigurable simulated video clock were fixed. The other gates passed 747 .NET tests and a 95.83% Core mutation score. Three symlink cases skipped for Windows permissions. No backend code changed. The existing main script warning remains at 245.47 kB against 220 kB.

### CAM-04 live verification

The paired Local pilot on the merged build from PR #119 played a real approved HLS stream for over 40 seconds. The playback clock and decoded frame count advanced beyond the initial 30-second deadline. Pausing only the browser player stopped progress. The tile released the relay, showed a labeled snapshot that decoded successfully after 30.9 seconds, and resumed advancing video on **Retry live**. Closing released the new relay and the test pairing was revoked. No footage or private inventory was added to Git.

CI passed on [PR #119](https://github.com/bgrovogel/HomeOS/pull/119). Earlier synthetic checks cover image stream stalls, failed snapshot requests and expired pairing. A static picture with advancing video timestamps still counts as playback. Physical wall panel testing remains under MIG-18.

- Not done and still required before checking MIG-18: legacy-versus-new parity runs for MIG-14 to MIG-17, offline recovery drills on a release candidate, physical Pi behavior, and the data migration rehearsal on an isolated copy, which needs Brandon's permission.

OPS-04 follow-up (2026-12-29, PR #146): an unreadable saved Home Assistant credential now asks to be connected again, a busy key file is retried, and key-ring paths through a link with a missing target or a trailing separator are rejected. Checked with synthetic data; the symbolic link cases are skipped on the owner's PC and the Linux behavior has not been run.

MIG-14 follow-up (2026-12-29, PR #147): more wordings of device commands get the refusal, appliance timers still start timers, and ENGINEERING.md records that the refusal is guidance only. Checked with synthetic commands and a synthetic Home Assistant.


### CAL-16 Calendar search

The isolated preview loaded the sample events but the new browser test timed out looking for Search events before implementation. After the change, 25 calendar and agenda checks passed, including title matching, filtering by time and person, changing periods, keyboard focus, phone layout and light and dark accessibility scans. The root tests, strict Angular build, Biome and web unit suite passed. The full web gate passed 344 of 345 browser tests. The stalled HLS fixture failed before its first simulated frame and failed twice in isolation. The calendar branch leaves the camera files alone.

The event list supplies the title, person, start time, date, edit rights and identifier. Calendar source and category filters remain open under [CAL-16](BACKLOG.md#cal) until the agenda can distinguish those fields.

The combined pilot build retained the camera recovery player and its corrected playback fixture. All 346 browser tests passed on that build using isolated synthetic data. The pilot served the new calendar module after the upgrade.

### CAL-16 Calendar sources and categories

The new source and Google invitation regressions failed on the search-only preview. After the changes, two subscriptions with the same provider and owner filtered independently. Synthetic iCalendar import retained multiple labels, and an event saved through the editor retained its category after reload. A synthetic Google sharing link generated no network submission. A corrected synthetic link was accepted through a stubbed endpoint. No personal subscription was used.

Local checks on the feature branch included npm test, Verify.ps1 with a main mutation base, and the focused browser run after the date layout changes. The root suite passed. The .NET suite passed 751 tests and skipped three symlink checks on this Windows account. The Core mutation score was 94.54%. The web suite passed 348 browser checks. The final focused run passed 28 including responsive calendar layouts, light and dark accessibility and the full accessible date. The existing initial JavaScript budget warning remains.

A stalled video fixture previously raised playing before its fake player started. Dispatching the event from its play method kept the freeze test deterministic without changing shipping camera playback. Deployment retains the pilot player separately. Rollback uses the saved pilot API binaries and previous client index together. Existing appointments need no database conversion. A newer strict client accepts missing labels from an older service. Roll back the web client and server together because earlier clients reject extra fields.

Sentinel reproduced a lost category on a confirmed assistant move. The synthetic regression wrote a category on a second screen, confirmed the stale save was blocked, then moved the appointment using the current version. Reading the event back returned null before the fix. The assistant now accepts the same optional category as the editor. The rerun retained the original label. Duplicate provider/owner subscriptions share numbered names across filtering, removal and confirmation. The focused Chrome rerun passed 25 checks.
