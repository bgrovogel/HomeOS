# Repository tools

This directory contains developer checks that run without access to a HomeOS installation.

Use `node --test tools/check-docs.test.mjs` to check Markdown links and folder guides. Regenerate the [repository map](../MAP.md) with `node tools/check-docs.mjs --write-map`.
