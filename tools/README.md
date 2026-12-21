# Repository tools

This directory contains developer checks that run without access to a HomeOS installation.

Use `node --test tools/check-docs.test.mjs` to check Markdown links and folder guides. Regenerate the [repository map](../MAP.md) with `node tools/check-docs.mjs --write-map`.

The [pilot](pilot) folder holds the scripts that install, start, stop and inspect an isolated pilot installation. Run its tests with `node --test tools/pilot/pilot.test.mjs`. The guide is in [ENGINEERING.md](../ENGINEERING.md#pilot-install-start-and-diagnostics).

`run-pilot.mjs` runs one pilot helper with PowerShell 7 for the root `pilot:*` npm scripts. It looks for `pwsh` on PATH, then in `.dotnet/pwsh` and `DOTNET_ROOT/pwsh`, passes arguments and the exit code through, and refuses any name that is not a helper. Run its tests with `node --test tools/package-scripts.test.mjs`.

`run-preview.mjs` starts the preview API and the built Angular UI together for `npm run app:start` and `npm run web:start`. It checks both ports first, waits for the API and then the web preview, and stops both on Ctrl+C. Its tests are in `tools/package-scripts.test.mjs`.
