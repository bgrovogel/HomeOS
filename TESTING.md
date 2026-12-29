# HomeOS testing and code conventions

Apply these conventions to new and changed code. Use source scanners or build checks where the rule can be measured reliably. Prove each new scanner on a passing sample and a failing sample, and include file and line in diagnostics. Record existing violations by rule before enabling a gate. Reduce the recorded baseline as code improves.

For behavior with a broad input space, add deterministic cases with a reproducible seed and test invariants such as calendar bounds or layout state round trips. Use independently prepared expected values and legacy parity fixtures when comparing an algorithm or migrating a module.

## Enforced in the build

- .NET treats warnings as errors with the latest recommended analyzers and nullable reference types. Test projects run NUnit and NSubstitute analyzers. Roslyn rejects classic NUnit assertions and constraint assertions without failure messages. Angular uses strict TypeScript and strict template checking.
- Source checks enforce descriptive identifiers in C# and TypeScript, with an allowlist for established terms such as ID and UI. Client property names remain compatible with stored and wire formats.
- Roslyn checks C# type and file names, contract grouping and nested production types.
- IDE0008 fails the C# build when an implicit local type hides what the initializer returns. Anonymous types and tuple deconstruction remain supported.
- C# production projects generate XML documentation and fail on undocumented public API. Document contracts once and use `<inheritdoc />` for implementations. Use JSDoc for public Angular component and service members. The compiler enforces the C# rule. A TypeScript source test enforces JSDoc on public Angular component and service members.
- Playwright specs import the shared fixture. A TypeScript source check rejects direct imports of Playwright test helpers and reports assertions without failure messages. The fixture checks that the isolated preview sends a frame-ancestors policy on its HTML entry point. Playwright uses zero retries.
- Source checks require explanations for C# and TypeScript suppressions, reject broad TypeScript ignores, and check C# log templates against an allowlist of fields. Review the actual values passed to logs.
- C# checks enforce inward project and Core source dependencies. Angular tests check imports, re-exports and literal dynamic imports across the Core, shared and feature folders.
- The documentation gate checks relative Markdown links and anchors, project and folder guides, the generated repository map, pinned source citations and the pull request checklist.
- Roslyn measures production methods and constructors against 50 lines and cyclomatic complexity 12. Existing overages have per-method limits that must fall when the code improves.
- Browser accessibility tests scan every shared dashboard route and verify its primary heading at phone width.
- Theme convention tests reject raw colours and theme selectors in component stylesheets, keep `--hos-ref-*` tokens inside the theme layer, and require the documented stylesheet order. Application styles must use semantic tokens. Raw colour and legacy variable exceptions have been removed.
- The Core project dependency check, coverage floors, mutation floor and Angular bundle budgets run in CI. The production build fails above 450 kB initially, 275 kB for any script or 8 kB for any component stylesheet.

## Conventions and pending automation

| Area | HomeOS convention |
| --- | --- |
| Assertions | Use NUnit's constraint model and Arrange, Act, Assert. Give assertions a meaningful failure message in NUnit and Playwright. Group multiple independent NUnit assertions with `Assert.EnterMultipleScope()`. The Roslyn gate checks adjacent independent assertions. Keep dependent checks outside the group and identify the earlier guard with a `// Prerequisite ...` reason when needed. |
| Test data | Reuse purposeful builders and shared synthetic cases for things like household owners, calendar dates and device outages. Use common host fixtures for API and persistence tests. Prefer `FakeTimeProvider` for time and NSubstitute for injectable collaborators, with its analyzer enabled. Exercise SQLite, serialization and HTTP behavior through their real boundaries. |
| Names and types | Use descriptive identifiers of at least three characters, with documented exceptions such as ID, UI, URI fragments or established protocol fields. Reserve `_` for discards or unused parameters. Keep a single top-level type named after its file, with related request and response records allowed together. Avoid nested production classes. Use explicit C# types when the initializer does not show the type. Keep `var` for obvious types, anonymous types and deconstruction. |
| Numeric types | Use decimal or integral quantities for money, portions that need exact decimals, and counters. Use floating point where rendering, geometry and device measurements require it. |
| Suppressions and logging | Justify each suppression and avoid broad ignores. Use structured log templates and omit addresses, names, tokens, camera links, household content and other sensitive values. |
| Architecture | Keep Core independent of frameworks, persistence and devices. Enforce dependency direction in project and source references. Keep Angular shared code independent of features, and compose features through public contracts at the application boundary. |
| Accessibility | Scan every navigable view with axe or document the reason for an exception. Check keyboard, touch and focus flow in browser tests. |
| Source references | When a guide relies on a precise source location, use one link ending in a GitHub line fragment and a matching inline HTML pin comment containing the expected code. |
| Change review | Use a pull request checklist for regression evidence, validation, logged data, privacy, accessibility, documentation and rollback. Add contract, restart, offline and recovery checks around stateful and device workflows. |

The pending automation is tracked in [the migration tracker](MIGRATION.md). New work follows the conventions during the rollout. Existing tests use synthetic fixtures and loopback services.
