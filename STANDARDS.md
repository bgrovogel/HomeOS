# HomeOS engineering standard

## Architecture decision 001 — modular monolith

One installation serves one household. Run a single ASP.NET Core application with an Angular browser client on phones, desktop and Pi 5 kiosks. The Node dashboard remains operational during migration. The preview is isolated. Home Assistant and the NVR remain independently operated systems.

Organize features around ownership. Calendar owns events and provider links. Household owns memberships and profiles. Meals owns recipes and plans. Shopping owns list items. Devices owns entity mappings. Layout owns per-screen preferences. Use in-process interfaces between modules. No cross-module table writes. Keep Core dependent only on runtime libraries. Put HTTP, EF Core, SignalR and vendor adapters outside Core. The Core assembly dependency test enforces the runtime boundary.

Extract a service only after recording evidence of independent scaling, runtime, isolation or deployment needs. A Python inference worker or high-load media processor is a candidate. Record the contract version, failure behavior, timeouts, authorization, observability, deployment cost and rollback before extraction. Do not require a broker or orchestrator to start a household installation.

## Maintainable code

- Follow SOLID at feature boundaries. Give each module one reason to change and keep its data and decisions with its owner. Add vendor implementations behind a small interface when the application genuinely needs interchangeable behavior. Keep each implementation's public promises consistent and keep infrastructure dependencies at the composition boundary.
- Keep it simple. Start with the smallest implementation that expresses the behavior clearly. Use descriptive names, straightforward control flow and explicit state transitions. Add a helper, interface or shared component when it makes call sites clearer or establishes a real boundary.
- Keep each business rule in one place. Share validation or calculation code when callers must agree. Favor local code when similar-looking behaviors have different owners or change independently.
- Make changes easy to trace. Follow a normal entry point through its feature, keep failure handling near the boundary, and name tests for the user-visible behavior they protect. Review state changes, dependencies, and rollback together.
- Use regression, dependency and complexity checks as evidence during review. Also review responsibility, readability and the cost of a likely next change. Ask whether a new calendar provider, kiosk preference or device adapter can be changed within its owning feature.

## Product and household boundaries

- Start with independent self-hosted installations. Make initial setup work without an existing account, floor plan, UniFi gear or cloud subscription. Never ship private household defaults. Store capabilities, time zone, language, units, branding and device choices as configuration.
- Provide authenticated HomeOS settings to add, test, update, and disconnect integrations. Treat provider addresses, account links, and device mappings as installation data. Store credentials on the server and exclude them from responses. Send the settings and sign-in redirects needed by authorized administrators, and use opaque identifiers for camera media. Keep public fixtures synthetic.
- Assign stable IDs to installations, households, users, profiles and stations. A profile selects presentation preferences. Authentication establishes identity. Server-side membership authorizes access. Derive household scope from authenticated context and verify every resource lookup, including exports, background jobs, caches, streams and notifications.
- Keep household-owned records scoped by household ID, including unique constraints. Use an installation-specific secret store. Require negative tests using two synthetic households before adding shared persistence. Never connect hosted customers to the current local dashboard.
- Before distributing, verify fresh install, upgrades, rollback, data portability, deletion, third-party licenses, support diagnostics and consent. Before shared hosting, separately review isolation, abuse controls, backup segregation, quotas, regional obligations and incident response. Prefer separate databases until evidence supports a different model.

## Code, data and operations

- Use pinned stable toolchains, locked restores, strict TypeScript and Angular templates, nullable C#, Roslyn and NUnit analyzers. Align TS to Angular's supported compiler. Keep standalone components focused on rendering. Use signals for view state and typed clients with runtime validation at API boundaries.
- Version HTTP and event contracts. Validate inputs and return consistent Problem Details errors. Define idempotency and concurrency behavior for writes. Propagate cancellation, limit retries to safe operations and distinguish stale data from live state.
- Store instants in UTC and retain source time zones for recurrence. Keep all-day dates independent of time zones. Version schemas, back up before upgrades, verify restore and rehearse rollback on disposable copies. Never migrate the live store as a test.
- Keep loopback-only until authenticated HTTPS, pairing, revocation and permission tests pass. Enforce sensitive actions server-side. Redact tokens, camera links, addresses and household content. Use correlation IDs, health checks and bounded logs. External telemetry is opt-in.
- Every widget needs configurable placement, size, style, visibility, reset and saved preferences. Provide touch, keyboard and screen reader access, reduced motion and clear empty, stale, error and recovery states. Lazy-load heavy views. Keep automation and credential handling on the server.

## Logging and analytics

Add structured diagnostics around operations where a household or maintainer may need to understand a failure or recovery. Use stable operation names, outcome codes, timing and correlation identifiers. Use bounded labels for metrics and capture request counts, durations and error rates. Sample or lower the level of routine polling events. Test both observable outcomes and sensitive-data exclusion.

Keep operational diagnostics local by default. Record analytics about household feature usage separately, with a defined purpose, consent and retention. Export or upload telemetry only when explicitly configured. Keep names, event and recipe content, addresses, credentials and camera URLs out of logs and metric labels.

## Change workflow

- Track every change with an item in the migration tracker or the backlog before starting it. Keep tracker IDs stable.
- Make each change on its own branch created from the current main. Name the branch with a type, the tracker ID and a short description in lowercase, such as ci/qa-13-secret-scanning. Use migration, feature, fix, qa, ci or docs as the type, and separate words with hyphens.
- Give one person or coding agent ownership of each branch. Do parallel work in separate Git worktrees, one branch per worktree, and do not edit another owner's worktree or branch.
- Start each commit subject with the tracker ID and an imperative summary, such as "MIG-11d Save and clear validated profile photos". Keep each commit focused on one change and do not end the subject with a period. Use this format for every commit, including follow-up fixes and documentation commits.
- Do not commit directly to main, push to main, or force-push a shared branch. Open a pull request for every change to main. This applies to everyone, including the owner and every coding agent.
- Push coding agent branches from a separate non-admin GitHub bot account with Write access. Never push agent work as the owner's account.
- Interim exception: until the separate bot account exists, coding agents push with the owner's GitHub account and open pull requests under it, so GitHub cannot record the owner's approval. The owner records approval as a comment on the pull request, and Sentinel still reviews every pull request. Switch to the bot account once it exists.
- Use the pull request template. Write a change summary that links the tracker item, and complete every checklist item. For an item that does not apply, explain why.
- Record the local verification commands and their results, and link the CI run. Do not report results that were not run.
- Get an independent review from Sentinel on every pull request.
- Record the owner's approval as a GitHub pull request approval on the bot account's pull requests.
- Merge into main only after Sentinel's review, the owner's approval and passing results from every CI job that applies to the change. A job CI skipped because the change does not touch its area does not apply. A run skipped because the pull request is a draft or CI is disabled is not a pass. Record any exception with owner and expiry.
- Temporary migration approval exception, granted by the repository owner (@bgrovogel) on December 14, 2026. The agent may merge reviewed migration pull requests without a separate owner approval for each PR. This expires when the owner withdraws it or before MIG-19 live cutover, whichever comes first. Review, verification and approval for live changes still apply.
- GitHub does not enforce these rules on this repository, and branch protection is not enabled. Each contributor and coding agent follows them, and the reviewer checks them before merging. If a commit reaches main outside a pull request, report it to the owner and do not rewrite main's history.

## Test and release policy

Follow the [testing and code conventions](TESTING.md) for build checks, assertion style and the convention rollout.

Use Arrange, Act, Assert sections in every unit test. Use behavior-focused names, one action under test, deterministic fixtures and observable outcomes. Parameterize boundary cases. Keep tests independent of order, live devices and credentials. Multi-step browser journeys may assert between actions.

| Gate | Automated now | Before expanding |
| --- | --- | --- |
| Backend | NUnit, in-process API tests, 400-year calendar invariant, Core dependency rule, Coverlet and Stryker | Adapter contracts, concurrency, SQLite migration and restore tests |
| Frontend | Vitest contract tests, strict compilation, Biome, initial bundle budget of 450 kB | Component harnesses, visual baselines and browser matrix |
| Experience | Chrome, axe, invalid responses, retry, touch and viewport checks | Keyboard and screen reader walkthrough, physical Pi and sustained streaming |
| Security | Dependency audits, locked installs and synthetic fixtures | Permission matrix, cross-household denial, secret scanning and redaction checks |

Fix defects with a failing regression test first. Submit focused changes with a backlog ID, test evidence, risk and rollback plan. Require review and the applicable CI jobs before release. Record any exception with owner and expiry. Branch protection is a separate administrator setting. Adopt the same checks when replacing legacy code. Do not retire a working feature until parity and rollback are verified.

## Pi 5 acceptance

Chrome emulation covers 1280×800, 800×1280 and 1024×600 with a minimum 44 CSS pixel target on the preview controls. On an actual Pi 5 record OS, Chromium, screen, scale and network. Test cold boot, kiosk recovery, rotation, touch keyboard, microphone, speakers, sleep and wake. Disconnect and restore Ethernet. Measure load, memory, temperature and dropped frames during camera and 3D use over 24 hours. Record results before buying more stations. Viewport tests cannot certify physical performance.
