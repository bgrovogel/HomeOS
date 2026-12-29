# Pairing on One Computer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Local and Hybrid profiles, only paired browsers can read or change household data.

**Architecture:** A file-backed device store and one-time code live in the key ring folder, outside database backups. One middleware refuses unpaired API requests. The Angular client shows a pairing screen when the hub answers 401, and Settings manages devices.

**Tech Stack:** ASP.NET Core (.NET 11), Data Protection, NUnit, Angular, Valibot, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-29-device-pairing-design.md](../specs/2026-12-29-device-pairing-design.md), delivery step 1.

## Global Constraints

- A code works once, for five minutes, and repeated wrong guesses are refused for a while.
- The hub stores only a digest of codes and device secrets; the cookie is one "the page's scripts cannot read".
- A device unused for 90 days must pair again.
- Nothing is opened to the network. The loopback, host and origin checks stay.
- The synthetic Development preview works without pairing. Cloud has no household routes.
- Tracker ID OPS-02. Failing test first. One PR for the whole plan, so CI runs once.
- Synthetic data only. No codes, secrets or digests in logs.
- One top-level type per file; TSDoc and XML summaries as the convention tests require.

Not in this step: replacing the camera pilot pairing, and closing open camera streams on removal. Both move to the step 2 plan, where the camera rules change for network access anyway. The camera routes require app pairing from this step on, in addition to their own.

## Review Focus

- A damaged or undecryptable device file: refuse all devices and keep running; a new code re-pairs. Never admit everyone.
- The clock jumps backwards: an old code does not come back to life.
- Two browsers submit the same code at once: exactly one pairs.
- The last device is removed while its page is open: the next request shows the pairing screen, not endless errors.
- The hub restarts: paired devices stay paired.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/HomeOS.Api/PairedDevice.cs` | Record of one device |
| `src/HomeOS.Api/DeviceStore.cs` | Encrypted device list: add, find by secret, touch, remove |
| `src/HomeOS.Api/PairingCodes.cs` | Issue and redeem the one-time code, with lockout |
| `src/HomeOS.Api/PairedDeviceGuard.cs` | Middleware that refuses unpaired requests |
| `src/HomeOS.Api/PairingEndpoints.cs` | Pair, list, issue code, remove |
| `web/src/features/access/pairing.ts`, `.html` | Screen an unpaired browser sees |
| `web/src/features/access/devices-with-access.ts`, `.html` | Settings section |

### Task 1: Device store and pairing code

**Files:** Create `PairedDevice.cs`, `DeviceStore.cs`, `PairingCodes.cs`; test `tests/HomeOS.Tests/DeviceStoreTests.cs`, `PairingCodesTests.cs`.

**Interfaces — Produces:**
- `record PairedDevice(Guid Id, string Name, string Digest, DateTimeOffset Paired, DateTimeOffset LastSeen)`
- `DeviceStore(HostingProfile, IDataProtectionProvider, TimeProvider)` with `string Add(string name)` (returns the secret: 48 hex characters), `PairedDevice? Accept(string? secret)` (null when unknown or unused for 90 days; updates `LastSeen` at most once an hour), `IReadOnlyList<PairedDevice> All()`, `bool Remove(Guid id)`, `void RemoveAll()`.
- `PairingCodes(HostingProfile, TimeProvider)` with `string Issue()` (8 digits, replaces any earlier code) and `bool Redeem(string? code)`.

Follow `TrustedCameraDisplays.cs` for encryption and the staged write; purpose `HomeOS.Devices.v1`, file `devices-{household:N}.bin`, code file `pairing-{household:N}.code` holding the digest, expiry and failure count. Both are read from disk when their last write time changes, so the command line can act on a running hub.

- [ ] **Step 1: Write failing tests** with a fake `TimeProvider` and a temporary folder:
  - `ADeviceIsAcceptedByItsSecretAfterARestart`: a second store over the same folder accepts it.
  - `ADeviceUnusedForNinetyDaysIsRefused`: accepted at 89 days, refused at 90 days after last use.
  - `ARemovedDeviceIsRefused`, `ADamagedDeviceFileRefusesEveryone`, `TheFileHoldsNoSecret`.
  - `ACodeWorksOnce`, `ACodeExpiresAfterFiveMinutes`, `FiveWrongGuessesCancelTheCode`, `OnlyOneOfTwoSimultaneousRedemptionsSucceeds`, `ASetBackClockDoesNotReviveAnExpiredCode` (expired codes are deleted when seen).
- [ ] **Step 2:** `dotnet test tests/HomeOS.Tests --filter "FullyQualifiedName~DeviceStore|FullyQualifiedName~PairingCodes"` fails to compile.
- [ ] **Step 3:** Implement to the interfaces. Compare digests with `CryptographicOperations.FixedTimeEquals`.
- [ ] **Step 4:** Same command passes.
- [ ] **Step 5:** Commit `OPS-02 Add the paired device store and one-time pairing code`.

### Task 2: Require pairing on the API

**Files:** Create `PairedDeviceGuard.cs`, `PairingEndpoints.cs`; modify `HostingProfile.cs`, `Program.cs`, `tests/HomeOS.Tests/IsolatedHost.cs`, `tools/pilot/Get-PilotDiagnostics.ps1`, `Start-Pilot.ps1`; test `tests/HomeOS.Tests/PairedDeviceApiTests.cs`.

**Interfaces — Consumes:** Task 1. **Produces:**
- `HostingProfile.RequiresPairing => Name is "Local" or "Hybrid"`.
- `GET /api/v1/health` → 200 `{ "status": "ok" }`, no household data, open. Pilot scripts probe it instead of capabilities.
- `POST /api/v1/pairing` `{ "code", "name" }` → 204 with cookie `homeos_device_{port}` (HttpOnly, SameSite=Lax, Path=/, Secure on HTTPS, 90 days, renewed on use); 401 for a bad code; 400 unless the name is 1–80 characters without control characters.
- `GET /api/v1/pairing/devices` → `[{ id, name, paired, lastSeen, current }]`; `POST /api/v1/pairing/codes` → `{ code }`; `DELETE /api/v1/pairing/devices/{id}` → 204 or 404.
- Open without pairing: `/api/v1/health`, `POST /api/v1/pairing`, `GET /api/v1/devices/account/callback`. Everything else under `/api/` answers 401.
- `IsolatedHost` gains `bool paired = true`: its clients carry a paired device cookie, so existing Local tests keep their meaning.

- [ ] **Step 1: Write failing tests:**
  - `EveryApiRouteRefusesAnUnpairedBrowser` — enumerate `EndpointDataSource` as `WriteRouteGuardTests` does, for reads and writes, Local and Hybrid; assert the set of routes not answering 401 equals exactly the three open ones.
  - `PairingWithTheIssuedCodeOpensTheHousehold`, `AUsedCodeDoesNotPairASecondBrowser`, `ARemovedDeviceGets401OnItsNextRequest`, `ThePreviewNeedsNoPairing`, `PairingFromAForeignOriginIsForbidden`.
- [ ] **Step 2:** `dotnet test tests/HomeOS.Tests --filter "FullyQualifiedName~PairedDeviceApi"` fails with 200 where 401 is expected.
- [ ] **Step 3:** Implement. Register the guard after `RequestOriginGuard`; match the open routes by method and exact path. Log pair and removal events with the device ID only.
- [ ] **Step 4:** `dotnet test tests/HomeOS.Tests` passes in full.
- [ ] **Step 5:** Commit `OPS-02 Refuse unpaired browsers in Local and Hybrid`.

### Task 3: Recovery commands

**Files:** Modify `Program.cs`; test `tests/HomeOS.Tests/PairingCommandTests.cs`.

**Interfaces — Consumes:** Task 1. **Produces:** `new-pairing-code` and `remove-all-devices`, run with the hub's usual configuration; the first prints the code to standard output. Neither starts a server.

- [ ] **Step 1: Write failing tests** calling the command entry point: `ANewCodeFromTheCommandLinePairsWithTheRunningHub`, `RemovingAllDevicesRefusesThemOnTheirNextRequest`, `TheCommandsAreRefusedForProfilesWithoutPairing`.
- [ ] **Step 2:** Run them; they fail.
- [ ] **Step 3:** Implement beside `restore-copy` in `Program.cs`.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `OPS-02 Add the pairing recovery commands`.

### Task 4: Pairing screen and device list

**Files:** Create the four `web/src/features/access/` files; modify `web/src/core/hosting.ts`, `web/main.ts`, `web/dashboard.html`; test `web/e2e/pairing.spec.ts`.

**Interfaces — Consumes:** Task 2's routes. **Produces:** `readHosting()` also returns `"unpaired"` when capabilities answers 401. Settings gains `#settings/access`, "Devices with access", shown when the capabilities `profile` is Local or Hybrid.

Copy: heading "Pair this device"; fields "Pairing code" and "Device name"; button "Pair"; failure "That code did not work. Get a new one from a paired screen or the hub."; buttons "Add a device", "Remove"; removing this device asks "Remove this screen? You will need a new code to use it again."

- [ ] **Step 1: Write failing browser tests** with routed responses, as `camera-widget.spec.ts` does: an unpaired browser sees only the pairing screen; a good code loads the dashboard; a bad code shows the failure copy; Settings lists devices, shows a new code and removes one; a 401 after removal returns to the pairing screen; an axe scan of both screens.
- [ ] **Step 2:** `npm run build; npx playwright test pairing` fails.
- [ ] **Step 3:** Implement. For the removed-device case, one check in the capabilities poll (`whileVisible` in `core/live.ts`) reloads the page on 401.
- [ ] **Step 4:** The same command passes, then `npx playwright test` in full.
- [ ] **Step 5:** Commit `OPS-02 Add the pairing screen and device list`.

### Task 5: Records and whole check

**Files:** Modify `ENGINEERING.md` (Loopback protection: pairing, open routes, recovery commands), `src/HomeOS.Api/README.md`, `docs/FEATURE-COMPARISON.md` (row A13 to Migrated, owner OPS-02, and recount), `BACKLOG.md` (OPS-02 note).

- [ ] **Step 1:** Update the records.
- [ ] **Step 2:** `npm test` and `./Verify.ps1` pass.
- [ ] **Step 3:** Rehearse on a disposable Local database: start the pilot, confirm 401, run `new-pairing-code`, pair, restart, confirm still paired, remove, confirm 401.
- [ ] **Step 4:** Commit, open one PR, independent security review (QA-13), merge when review and CI are clean.
