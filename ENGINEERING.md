# HomeOS architecture and quality gates

The existing Node dashboard remains active. The pilot uses ASP.NET Core, a framework-independent C# core and a strict TypeScript Angular client. The window preview shows inclusive dates. In Development the calendar editor stores changes only in the preview process. Restarting the preview API resets all appointments. Imported fixtures remain read-only. Try February 28 through March 1, 2028 to see synthetic events. It has no access to accounts, household data or devices.

## Verify on Windows

Use the stable SDK pinned in global.json, Chrome and Node 26.15.0. A project-local .dotnet SDK is also recognized. From the root run these commands in PowerShell.

    npm ci --ignore-scripts
    npm test
    npm ci --prefix web --ignore-scripts
    ./Verify.ps1

CI runs on pull requests and only starts the jobs a change needs, using the path rules in [tools/ci-changes.mjs](tools/ci-changes.mjs). `./Verify.ps1` runs everything; `./Verify.ps1 -Only web` (or `tools`, `dotnet`, `mutation`) runs one part. Mutation testing runs in CI only when Core or the .NET build settings change. On a pull request that changes only Core code among those, it mutates just the changed Core files, and the 80% score applies to them. Changing or removing existing test lines brings back the full run, and a weekly workflow mutates everything. Draft pull requests are not checked. To stop a run, use Cancel in the Actions tab or convert the pull request to draft. To turn checks off, set the repository variable `CI_DISABLED` to `true`. To run every job on a branch, use Run workflow on HomeOS checks.

The CI jobs restore locked NuGet dependencies, check whitespace and Roslyn diagnostics, runs NUnit via Microsoft.Testing.Platform, collects Coverlet results and runs Stryker.NET against Core. Each C# assembly needs 90% line and 85% branch coverage. Core needs an 80% mutation score. Web checks include npm audit at high severity, Biome, strict TypeScript, production build, Vitest and Chrome. Vitest measures contract.ts and calendar.ts. Playwright tests the rendered interface, a failed request and recovery, narrow layout and axe. Automated scans do not replace keyboard or screen reader checks.

For manual preview use two terminals. Run dotnet run --project src/HomeOS.Api --urls http://127.0.0.1:5187 and npm --prefix web run preview after building. Visit http://127.0.0.1:5188. Keep services on loopback. To use other ports, set `HOMEOS_API_PORT` and `HOMEOS_WEB_PORT` to integers from 1 to 65535 and pass `--urls http://127.0.0.1:<HOMEOS_API_PORT>` to the API. The preview port, the preview proxy and the Playwright servers follow these variables. Leave them unset to keep 5187 and 5188. Verify.ps1 runs the browser suite on ports 5287 and 5288 through these variables so it can run while the preview is open, and the suite allows the browser origin of its own web port.

## Change policy

- Pin stable releases and review upgrades through CI. Keep SDK, lockfiles and CI versions in sync.
- Keep domain rules in Core and transport concerns in Api. Validate external data at runtime. Keep credentials server-side. Use synthetic fixtures.
- Add regression tests for fixes. Give each widget shared layout metadata, accessible controls, editable settings, persistence and error handling.
- Before migrating records, add EF Core SQLite migration and rollback tests against disposable databases. Before live updates, test SignalR disconnect, authorization and event ordering. Introduce Python only for a demonstrated service need.
- Before network rollout, test authentication, permissions, secret redaction, backups and recovery. Track load, visual regression, cross-browser, physical screen and security testing in BACKLOG.md. Repository branch enforcement is separate.

See [HomeOS standards and architecture decision](STANDARDS.md).

## Hosting profiles

The Angular client discovers server capabilities at GET /api/v1/capabilities. An invalid or unavailable response hides editing. The active Node household is separate from every pilot profile.

| HomeOS__Profile | Calendar behavior | Network behavior |
|---|---|---|
| Development (default) | Sample appointments and simulated imports in disposable SQLite memory | No remote account |
| Local | Empty household calendar in a dedicated SQLite file | Local only |
| Hybrid | Same durable local behavior | Cloud connectors disabled pending pairing and consent |
| Cloud | Date-window calculation and capability discovery only | No household endpoints, device links or database |

For a Local pilot run the following in a separate PowerShell terminal from the repository root. Keep the same generated household GUID for subsequent launches. Use an empty, dedicated file on a local disk. Do not reuse any existing application database.

    $env:HomeOS__Profile = 'Local'
    $env:HomeOS__Household = [guid]::NewGuid().ToString()
    $env:HomeOS__Database = Join-Path $env:LOCALAPPDATA "HomeOS-pilot.db"
    dotnet run --project src/HomeOS.Api --urls http://127.0.0.1:5187

Launch the web preview as above. For Hybrid use the same household ID and database path. Persistent profiles support Family and owners from a staged people section. Never put the SQLite file, sidecars or configuration secrets in source control.

Scope is fixed by server configuration. Every row uses a household and appointment composite key. A database concurrency token enforces stale-write rejection and detached dates use a single SaveChanges transaction. This boundary assumes one trusted installation per host. It is not authentication. Keep all deployments on loopback. The pilot uses SQLite schema version 2. Remaining record migration and live rehearsal are tracked separately.

### Device pairing

Local and Hybrid admit only paired browsers. Every route under /api/ answers 401 to an unpaired one, except GET /api/v1/health, POST /api/v1/pairing and the Home Assistant sign-in return. The Development preview needs no pairing. The hub keeps encrypted device and code files beside the key ring, outside database backups, and stores only digests of secrets. A code works once, for five minutes, and five wrong guesses cancel it. A device unused for 90 days lapses. Removing a device cancels any outstanding code and ends its open camera pictures.

Run these from the hub with its usual HomeOS settings, for example when no paired screen is left:

```
dotnet HomeOS.Api.dll new-pairing-code
dotnet HomeOS.Api.dll remove-all-devices
```

The commands change nothing and exit with an error when the settings point at a folder with no hub data for that household. After starting a Local or Hybrid pilot, Start-Pilot.ps1 prints the lines to run.

The browser sends its cookie to any port of the same host name, so another web server on this computer, even one run by another account, receives the secret if the browser visits it.

Pairing does not protect against a program running on the hub under the same account, which can read these files.

### Loopback protection

Every profile answers only to loopback host names and browsers must prove which site is writing. AllowedHosts in appsettings.json lists localhost, 127.0.0.1 and [::1] with any port. Any other Host header receives 400, which stops DNS rebinding because a rebound name never matches. The port is not pinned because the preview proxy keeps the browser's Host, which carries the preview's port.

POST, PUT, PATCH and DELETE are accepted when the Origin header is this site (the same scheme, host and port as the request) or is listed in HomeOS:AllowedOrigins. The default list holds the web preview on port 5188, http://127.0.0.1:5188 and http://localhost:5188, for a proxy that forwards requests with the API's own Host. The bundled Vite proxy keeps the browser's Host, so a custom web port needs no entry. Add another loopback origin, for example HomeOS__AllowedOrigins__2=http://localhost:4200 when the Angular client runs on a different port. Index 0 and 1 replace the defaults. Any other Origin, including null, receives 403. A request that carries browser fetch metadata (Sec-Fetch-Site) but no Origin is also refused. Clients that send neither, such as curl and tests, are accepted because only browsers can be driven by another site. Reads are not restricted by Origin, and the API sends no CORS headers.

Development, Local and Hybrid refuse to start when urls (--urls or ASPNETCORE_URLS), Kestrel endpoint URLs, HTTP_PORTS or HTTPS_PORTS would listen beyond loopback, when AllowedHosts is missing, a wildcard or names a non-loopback host, Local and Hybrid also refuse a non-loopback entry in HomeOS:AllowedOrigins. Cloud has no household routes, so it does not check the binding address. Development and Cloud still enforce AllowedHosts and the Origin rule. A hosted Cloud deployment must set AllowedHosts and HomeOS:AllowedOrigins for its own domain. Hybrid stays loopback-only until the pairing, encrypted transport and authentication tests above pass.

The settings above are checked before the server starts. After it starts, Development, Local and Hybrid also read the addresses the server actually bound, so a listen call made in code or a setting the check does not read still stops startup with a message naming the bound address. The check runs once the server is already listening, so the exposure lasts only until startup stops.

Cloud is a stateless capability demonstration. Before offering hosted calendar writes, implement authenticated household resolution, shared durable storage with conditional writes, request deduplication and a managed scheduling adapter. Verify multiple worker instances and cold starts using the same tests. Before enabling Hybrid connectivity require explicit pairing, revocation, encrypted transport and offline reconciliation tests. No provider resources are provisioned by these settings.

## Offline calendar import

Development reads an embedded ICS sample anchored on leap day 2028. Local and Hybrid look for one optional read-only file at <database-path>.feeds/<household-guid-without-hyphens>/Family.ics using lowercase GUID digits. Use a dedicated synthetic calendar outside the repository. Cloud exposes no calendar data routes.

The feed is checked at startup and every ten minutes. A missing file after first load, unreadable file, oversized file (more than 2,000,000 bytes) or parse failure marks the feed stale. The last successful snapshot stays in memory until a successful refresh or process restart. Replace the file atomically to avoid partial reads. A valid empty calendar clears the snapshot. GET /api/v1/calendar/feeds reports owner and stale status. The Angular agenda checks the status when loading a date range and every ten minutes.

Import covers event starts from seven local days ago through 92 days ahead. Named and UTC times use the server time zone. Floating wall times and all-day dates keep their calendar labels. The file adapter uses the Family owner independently of linked subscriptions.

## Read-only subscriptions

Open Family calendar, then Calendar subscriptions. In Development the sample buttons never send provider requests. In Local and Hybrid paste an ICS subscription link for Google, Apple or Outlook, select an owner name and link it. Reject redirects and non-provider hosts. Imported events are visible to everyone using the installation. The owner field filters the display and does not grant privacy. Remove a connection to stop its imports. This is one-way import. Provider account sign-in and calendar writes remain separate backlog work.

The API uses ASP.NET Data Protection scoped by household to protect subscription URLs in SQLite. Do not put private links in logs, screenshots or commits. If a saved link cannot be decrypted the feed shows as stale and the API logs one warning that carries only the operation and household ID. Remove the link and link the calendar again.

### Key ring (OPS-04)

Local and Hybrid persist the Data Protection key ring to a directory outside the repository and outside the database folder. Set `HomeOS__KeyRing` to an absolute directory. Without it the ring lives in `HomeOS/DataProtection-Keys` under the account's local application data folder (`%LOCALAPPDATA%` on Windows, `~/.local/share` elsewhere). Startup stops if the directory is relative, inside the database folder, inside a Git working tree (any parent holds a `.git` folder or file), is or sits below a symbolic link or junction, or cannot be chosen. The application name is fixed to `HomeOS`, so moving or republishing the app keeps saved links readable. Development keeps keys in memory and Cloud has no feeds.

- Windows: keys are encrypted at rest with DPAPI for the current user. Run HomeOS under the same account every time. A different account, such as a service, starts a new ring and needs relinking.
- Linux, macOS and Raspberry Pi: DPAPI is not available, so key XML is stored unencrypted. HomeOS restricts the directory to its owner (mode 0700). Rely on full-disk encryption and file permissions. Certificate protection is a separate decision.
- Back up the key ring separately from the database, never in the same archive or folder. A database restored without its ring leaves every saved link stale. Never delete key files. Old keys are required to read older links and the ring adds new keys on its own schedule.
- Never commit the ring. The `key-*.xml`, `*.pfx` and `*.p12` patterns are ignored.
- Links saved before OPS-04 used a ring bound to the old content root path and cannot be read. After upgrading they show as stale. Remove each one and paste the provider link again. The old ring is left untouched.
- Remove the old ring yourself once every link has been pasted again and shows as current, and the new ring is backed up. It is the folder `%LOCALAPPDATA%\ASP.NET\DataProtection-Keys` on Windows or `~/.aspnet/DataProtection-Keys` elsewhere. HomeOS never deletes it. On Linux and Raspberry Pi it holds unencrypted key XML, so do not leave it behind. Delete only the old folder, never the new ring named by `HomeOS__KeyRing`.
- OPS-04 is not complete. Plaintext legacy secrets, Windows ACL checks, non-Windows key protection, log redaction elsewhere and old-ring cleanup are tracked as OPS-04a to OPS-04e in [the operations backlog](BACKLOG.md#ops). Key ring location and the other open decisions wait for the owner.
- Rollback: revert the OPS-04 change. Links saved before the change work again if the content root has not moved. Links saved afterwards become stale and must be linked again.

The last good event snapshot lives in memory and refreshes every ten minutes. The pilot allows up to 24 distinct links and expects one active application instance per installation. Cloud exposes no feed endpoints.

## Pilot database recovery

New pilot databases start at version 2. On first upgrade of a recognized unversioned or version 1 SQLite pilot database, HomeOS writes a sibling snapshot ending in .pre-v2-<unique ID>.db before changing tables in a transaction. Unknown tables, incompatible column layouts and newer versions stop startup. Backups contain household data. Restrict access and retain the Data Protection key ring separately.

For offline rollback stop the pilot, keep the current database untouched and restore a snapshot to a fresh path. Use absolute paths with this command.

    dotnet run --project src/HomeOS.Api -- restore-copy "<snapshot>" "<new database path>"

The command opens the source read-only, uses the SQLite backup API and checks the copy. It refuses an existing destination. Reopen the restored copy using the matching previous release, household ID and key ring. Running the current release against an older copy upgrades it again. The snapshot covers the full pilot database including every household in that file. It excludes offline feed files and the original Node dashboard.

## Offline household staging

Use synthetic fixtures only until the owner approves a live rehearsal. Supply absolute paths and a nonempty household GUID. The target must be new.

    dotnet run --project src/HomeOS.Api -- stage-household "<synthetic.json>" "<new database path>" "<household GUID>"

The importer validates top-level record groups, stages recognized sections in one in-memory SQLite transaction and makes a checked copy into a new file. It rejects unknown groups, duplicate keys and invalid container types. A household-specific source fingerprint protects against accidental reimport of different data and section revision numbers guard against stale writes. The command never overwrites an existing file.

Staging converts local appointments and household names for the pilot. It checks event counts, names, dates, times, repetition and skipped dates before creating the target. Other sections still need module-specific conversion and reconciliation. Do not import connections.json, account secrets, camera credentials or browser-local settings into Sections. Treat the resulting database and its backups as private.

## Home Assistant account setup in the pilot

In the HomeOS preview, open **Settings → Home Assistant → Sign in with a Home Assistant address**. Enter the address and complete sign-in on the Home Assistant page. Use HTTPS for Home Assistant on another machine. The account form also accepts HTTP for loopback addresses on the same machine. The saved refresh token is encrypted for the selected origin and client. Existing installations with a configured server can keep using their sign-in shortcut.

Use the synthetic provider for development, and keep Local and Hybrid deployments on loopback until device pairing and permission checks are complete.

## Pilot install, start and diagnostics

The root npm scripts `web:build`, `web:preview` and `web:start` (alias `ui:rebuild`) build and serve the Angular client from the repository root; see [README.md](README.md#build-and-view-the-angular-ui). The scripts in [tools/pilot](tools/pilot) install, start, stop and inspect an isolated pilot of the .NET and Angular application. They need PowerShell 7 (the scripts refuse older versions). They are tested on Linux, and the Windows run is the CI `checks` job. They never touch the legacy dashboard, a live Home Assistant, an existing database or any account or device. Install does use the network to restore NuGet and npm packages with locked versions and `--ignore-scripts`, and diagnostics makes read-only HTTP requests to loopback and, when asked, to the named Home Assistant.

    ./tools/pilot/Install-Pilot.ps1 -Destination <new folder outside this checkout>
    ./tools/pilot/Start-Pilot.ps1 -InstallPath <that folder> -HostingProfile Local
    ./tools/pilot/Get-PilotDiagnostics.ps1 -InstallPath <that folder>
    ./tools/pilot/Stop-Pilot.ps1 -InstallPath <that folder>

The same helpers run through npm, which finds PowerShell 7 with [tools/run-pilot.mjs](tools/run-pilot.mjs): `npm run pilot:install -- -Destination <new folder> -CheckOnly`, `npm run pilot:start -- -InstallPath <folder>`, `npm run pilot:diagnostics -- -InstallPath <folder>` and `npm run pilot:stop -- -InstallPath <folder>`.

Install checks Git, Node 22 or newer, npm and the exact .NET SDK pinned in global.json, then clones the committed source at `-Ref` (default HEAD) into <folder>/app. Uncommitted work is left out and reported. It restores with locked dependencies, publishes the API to <folder>/api, builds the web client and creates empty data, logs and run folders with an install.json record. The destination must be new or empty. Add `-CheckOnly` to test prerequisites without installing. Add `-SkipBuild` to clone only.

Start binds the API and the web preview to 127.0.0.1 and waits until `/api/v1/health` answers through both. Ports come from `-ApiPort` and `-WebPort`, then HOMEOS_API_PORT and HOMEOS_WEB_PORT, then 5187 and 5188. A busy port stops the start and leaves the other process alone. Local and Hybrid store a generated household ID and the dedicated database under <folder>/data, and a key ring folder under <folder>/keys is passed as HomeOS__KeyRing. On a base without OPS-04 that folder stays empty and unused, and Data Protection keys go to the default per-user location. An existing database is refused unless `-AllowExistingDatabase` is given for a disposable copy. In that case Start first copies the database, and its -wal and -shm files, to <name>.pre-pilot-<time>.bak beside it, and starts nothing if the copy fails. Output goes to <folder>/logs, each start replacing the last. Stop ends only the processes recorded in <folder>/run whose start times still match.

Diagnostics is read-only. It reports versions, profile settings checked against the rules in HostingProfile, port use, API and web health, the calendar feed status, log files and optionally a Home Assistant connection. Point `-HomeAssistantUrl` and `-HomeAssistantTokenFile` at the isolated test instance. A non-loopback address is refused without `-AllowNonLoopbackHomeAssistant`, which needs the owner's approval. The report is built from fixed fields (versions, statuses, counts, ports), and text that comes from outside is passed through a pattern filter. That filter masks known shapes such as tokens, cookie and key headers, emails, internal host names, IP and hardware addresses, key blocks, calendar links, query strings, user folders and the exact token it read. A pattern filter cannot prove that nothing sensitive remains, so read a report before you share it. Log text is withheld unless `-IncludeLogText` is given with `-TailLines`, and then only the level and category of .NET logger header lines are shown. Everything else in the logs is counted, not printed. Owner names are reported as counts. `-OutFile` creates a new file readable by its owner only. It refuses an existing file unless `-Force` is given, resolves `..` and symbolic links first, and refuses any path under a folder named `private` or inside the install folder other than its logs folder. It exits 1 when a check fails. Add `-Json` for a machine-readable report.

To roll back, stop the pilot and delete the install folder. Nothing outside it changes. `GET /api/v1/health` is the readiness probe. The scripts do not start a Home Assistant VM, a browser or an automatic startup, and Pi behavior still needs a physical Pi. See [the feature comparison](docs/FEATURE-COMPARISON.md) for what the new application does not yet cover.

## API reference

The isolated Development preview serves Swagger UI at http://127.0.0.1:5187/swagger and its generated contract at http://127.0.0.1:5187/openapi/v1.json. The reference uses endpoint metadata and production C# XML comments. Both routes require the ASP.NET Development environment and the HomeOS Development profile. Example requests use the preview's synthetic data.

See the [preview documentation guard](src/HomeOS.Api/Program.cs#L28) for the exact environment and profile condition. <!-- pin: builder.Environment.IsDevelopment() && profile.Samples -->

## Commands, speech and timers

Ask HomeOS appears in the dashboard header when household storage is available. POST /api/v1/assistant/commands interprets the legacy command grammar against the screen's local date and never writes household data. Timer requests return a duration. Grocery requests return item names, which the dashboard adds through POST /api/v1/household/groceries/additions with the current list version in `If-Match`. The endpoint answers 428 without that header and 412 when the list has changed. Scheduling and move requests return a draft appointment for review. A move includes the appointment version, so a change made on another screen is rejected with "Calendar changed. Please start again." Moving works only for one non-repeating local appointment without an end time, as in the legacy dashboard.

Device phrases such as "turn on the kitchen lights" or "can you start the vacuum" are refused and nothing is sent to Home Assistant or any device. The refusal is guidance for the person asking, not a safety gate: it matches wording and will miss some. Before commands may control anything, the server needs an allowlist of entities and actions, authorisation of the caller and an explicit confirmation by the user. Timers are stored as deadlines in browser storage, chime through Web Audio and require the tab to stay open. Speech uses the browser Web Speech API only when it reports on-device recognition for US English, installing the browser's free language pack when offered. Browsers that would send audio to a remote recognizer, or have no recognizer, keep the typed command. A spoken grocery addition waits until the family checks the transcript and taps Run.

## Local diagnostics

Matched versioned API routes emit the `homeos.api.requests` counter and the `homeos.api.duration` histogram in milliseconds through the `HomeOS.Api` meter. Labels are the application route template, bounded HTTP method and response code. Routine outcomes are logged at Debug, with server failures at Warning. The default host suppresses routine framework request messages that can include query strings.

For an isolated troubleshooting run, set the `Logging:LogLevel:HomeOS.Api.RequestTelemetry` configuration key to `Debug`. The API publishes metrics in process for a local listener. Persistent storage, a viewer and external export are separate configuration work. Household usage analytics remain a separate feature.

### Profile ownership

Within a local HomeOS process, profile and calendar writes are serialized. Renaming a profile retains its ID and transfers named references in one SQLite transaction. Removing a profile transfers those references to Family. Existing appointment editors receive a new version tag when an appointment owner changes. The built-in Family profile can have a photo but keeps its name and membership.
