# Repository map

Update this file with `node tools/check-docs.mjs --write-map`.

- [.github](.github/README.md) — This directory defines the checks GitHub runs for HomeOS changes.
- [docs](docs/README.md) — This directory records household rollout decisions and reference material for HomeOS.
- [src](src/README.md) — This directory contains the HomeOS API and framework-independent Core libraries.
- [src/HomeOS.Api](src/HomeOS.Api/README.md) — This project hosts versioned HTTP endpoints and adapts Core behavior to persistence and external services.
- [src/HomeOS.Core](src/HomeOS.Core/README.md) — This project contains the calendar and household rules that run independently of HTTP and persistence.
- [tests](tests/README.md) — This directory contains the NUnit project for HomeOS production code and conventions.
- [tests/HomeOS.Tests](tests/HomeOS.Tests/README.md) — This project tests Core behavior, API contracts, isolated persistence and source conventions.
- [tools](tools/README.md) — This directory contains developer checks that run without access to a HomeOS installation.
- [web](web/README.md) — This project contains the Angular HomeOS preview and communicates with the API through versioned HTTP contracts.
- [web/e2e](web/e2e/README.md) — This directory contains shared Playwright fixtures for the Angular preview.
- [web/src/core](web/src/core/README.md) — This directory owns client configuration and shared runtime services used by feature components.
- [web/src/features](web/src/features/README.md) — This directory groups client views and browser behavior by feature ownership.
- [web/src/shared](web/src/shared/README.md) — This directory owns the Direction D primitives and application shell used by every dashboard route.
- [web/src/shared/shell](web/src/shared/shell/README.md) — This directory owns the Direction D AppShell: wall icon rail, desktop grouped sidebar, phone tab bar, home-control strip and quick add.
- [web/src/shared/ui](web/src/shared/ui/README.md) — This directory contains the Direction D buttons, fields, cards, chips, switches, dialogs, avatars, status messages and icon helper.
