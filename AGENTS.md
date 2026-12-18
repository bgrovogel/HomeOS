# HomeOS contributor instructions

Read these guides before implementing or reviewing a change. They apply to people and coding agents.

- [Engineering standards](STANDARDS.md) defines architecture, clean code, privacy and release rules.
- [Testing conventions](TESTING.md) defines test structure, enforced checks and pending gates.
- [Engineering guide](ENGINEERING.md) explains the isolated preview and local verification.
- [Migration tracker](MIGRATION.md) sets the current order of work. Use the [delivery order and feature backlog](BACKLOG.md#delivery-order) to pick the next small change and check its dependencies.
- [Repository map](MAP.md) locates the owning module and its README.
- [Local household references](docs/LOCAL-REFERENCES.md) explains where to find installation-specific material.

## Working in HomeOS

- Check Git status and preserve existing work. Keep each change in its owning feature and follow SOLID, KISS and DRY as described in the engineering standards.
- Write a failing regression test for a behavior change, then implement and verify it. Use NUnit with Arrange, Act, Assert for C# and the shared Playwright fixture for browser tests.
- Instrument new behavior with useful structured diagnostics and bounded metrics where appropriate. Follow the logging and analytics rules in the engineering standards. Use synthetic data for verification.
- Run `npm.cmd test` and `./Verify.ps1` from the repository root before committing a migration or implementation change. Record the verification in the migration tracker, keep each commit focused, and check CI.
- Follow the change workflow in the engineering standards for branches, commits, pull requests, worktrees and changes to main.
- Use the isolated preview for development. Live household data, accounts, devices, deployments and cutover require explicit authorization.

Update the detailed guides when an agreed standard changes. Keep this file focused on where to find the rules and how to begin.
