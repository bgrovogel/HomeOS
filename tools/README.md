# Repository tools

This directory contains developer checks that run without access to a HomeOS installation.

Use `node --test tools/check-docs.test.mjs` to check Markdown links and folder guides. Regenerate the [repository map](../MAP.md) with `node tools/check-docs.mjs --write-map`.

The [pilot](pilot) folder holds the scripts that install, start, stop and inspect an isolated pilot installation. Run its tests with `node --test tools/pilot/pilot.test.mjs`. The guide is in [ENGINEERING.md](../ENGINEERING.md#pilot-install-start-and-diagnostics).
