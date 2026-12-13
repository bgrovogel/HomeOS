# HomeOS testing and code conventions

Apply these conventions to new and changed code. Use source scanners or build checks where the rule can be measured reliably. Prove each new scanner on a passing sample and a failing sample, and include file and line in diagnostics. Record existing violations by rule before enabling a gate. Reduce the recorded baseline as code improves.

## Enforced in the build

- .NET treats warnings as errors with the latest recommended analyzers and nullable reference types. Test projects run NUnit and NSubstitute analyzers. A Roslyn check rejects classic NUnit assertions. Angular uses strict TypeScript and strict template checking.
- C# production projects generate XML documentation and fail on undocumented public API. Document contracts once and use `<inheritdoc />` for implementations. Use JSDoc for public Angular component and service members. The C# rule is compiler-enforced. The JSDoc convention is reviewed pending automation.
- Playwright specs import the shared fixture. A TypeScript source check rejects direct imports of Playwright test helpers. The fixture checks that the isolated preview sends a frame-ancestors policy on its HTML entry point. Playwright uses zero retries.
- Browser accessibility tests scan every shared dashboard route and verify its primary heading at phone width.
- The Core project dependency check, coverage floors, mutation floor and the Angular initial bundle limit run in CI.

## Conventions and pending automation

| Area | HomeOS convention |
| --- | --- |
| Assertions | Use NUnit's constraint model and Arrange, Act, Assert. Give assertions a meaningful failure message in NUnit and Playwright. Group multiple independent NUnit assertions with `Assert.EnterMultipleScope()`. Keep dependent prerequisites outside the group. |
| Test data | Reuse purposeful builders and shared synthetic cases for things like household owners, calendar dates and device outages. Use common host fixtures for API and persistence tests. Prefer `FakeTimeProvider` for time and NSubstitute for injectable collaborators, with its analyzer enabled. Exercise SQLite, serialization and HTTP behavior through their real boundaries. |
| Names and types | Use descriptive identifiers of at least three characters, with documented exceptions such as ID, UI, URI fragments or established protocol fields. Reserve `_` for discards or unused parameters. Keep a single top-level type named after its file, with related request and response records allowed together. Avoid nested production classes. Use explicit C# types when the initializer does not show the type. Keep `var` for obvious types, anonymous types and deconstruction. |
| Numeric types | Use decimal or integral quantities for money, portions that need exact decimals, and counters. Use floating point where rendering, geometry and device measurements require it. |
| Suppressions and logging | Justify each suppression and avoid broad ignores. Use structured log templates and omit addresses, names, tokens, camera links, household content and other sensitive values. |
| Architecture | Keep Core independent of frameworks, persistence and devices. Enforce dependency direction in project and source references. Keep Angular shared code independent of features, and compose features through public contracts at the application boundary. |
| Accessibility | Scan every navigable view with axe or document the reason for an exception. Check keyboard, touch and focus flow in browser tests. |
| Documentation | Keep a README in each project and top-level source or tooling directory. Describe its purpose and dependency boundaries. Keep a repository map and check relative Markdown links, anchors and pinned source references. |
| Complexity | Use 50 lines and cyclomatic complexity 12 as review limits for C# production methods and constructors. Record and ratchet existing exceptions when adding automated measurement. |
| Bundle size | Keep the existing initial bundle budget. Add per-script and component-style budgets based on measured builds and the Pi kiosk experience. |
| Change review | Use a pull request checklist for regression evidence, validation, logged data, privacy, accessibility, documentation and rollback. Add contract, restart, offline and recovery checks around stateful and device workflows. |

The pending automation is tracked in [the migration tracker](MIGRATION.md). New work follows the conventions during the rollout. Existing tests use synthetic fixtures and loopback services.
