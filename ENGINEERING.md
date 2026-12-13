# HomeOS architecture and quality gates

The existing Node dashboard remains active. The pilot uses ASP.NET Core, a framework-independent C# core and a strict TypeScript Angular client. The window preview shows inclusive dates. The calendar editor stores changes only in the preview process. Restarting the preview API resets all appointments. Imported fixtures remain read-only. Try February 28 through March 1, 2028 to see synthetic events. It has no access to accounts, household data or devices.

## Verify on Windows

Use the stable SDK pinned in global.json, Chrome and Node 26.15.0. A project-local .dotnet SDK is also recognized. From the root run these commands in PowerShell.

    npm ci --ignore-scripts
    npm test
    npm ci --prefix web --ignore-scripts
    ./Verify.ps1

The foundation job restores locked NuGet dependencies, checks whitespace and Roslyn diagnostics, runs NUnit via Microsoft.Testing.Platform, collects Coverlet results and runs Stryker.NET against Core. Each C# assembly needs 90% line and 85% branch coverage. Core needs an 80% mutation score. Web checks include npm audit at high severity, Biome, strict TypeScript, production build, Vitest and Chrome. Vitest measures contract.ts and calendar.ts. Playwright tests the rendered interface, a failed request and recovery, narrow layout and axe. Automated scans do not replace keyboard or screen reader checks.

For manual preview use two terminals. Run dotnet run --project src/HomeOS.Api --urls http://127.0.0.1:5187 and npm --prefix web run preview after building. Visit http://127.0.0.1:5188 and stop both before running tests. Keep services on loopback.

## Change policy

- Pin stable releases and review upgrades through CI. Keep SDK, lockfiles and CI versions in sync.
- Keep domain rules in Core and transport concerns in Api. Validate external data at runtime. Keep credentials server-side. Use synthetic fixtures.
- Add regression tests for fixes. Give each widget shared layout metadata, accessible controls, editable settings, persistence and error handling.
- Before migrating records, add EF Core SQLite migration and rollback tests against disposable databases. Before live updates, test SignalR disconnect, authorization and event ordering. Introduce Python only for a demonstrated service need.
- Before network rollout, test authentication, permissions, secret redaction, backups and recovery. Track load, visual regression, cross-browser, physical screen and security testing in BACKLOG.md. Repository branch enforcement is separate.

See [HomeOS standards and architecture decision](STANDARDS.md).
