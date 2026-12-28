import assert from "node:assert/strict";
import { test } from "node:test";
import { areasFor } from "./ci-changes.mjs";

const none = { legacy: false, tools: false, dotnet: false, mutation: false, web: false };
const all = { legacy: true, tools: true, dotnet: true, mutation: true, web: true };
const only = (...names) => ({ ...none, ...Object.fromEntries(names.map(name => [name, true])) });

const cases = [
 ["documentation runs no heavy job", ["MIGRATION.md", "docs/a.png", "web/README.md", ".github/pull_request_template.md"], none],
 ["Angular code runs the web job", ["web/src/features/meals/meals.ts"], only("web")],
 ["web packages also run the pilot tool tests", ["web/package-lock.json"], only("tools", "web")],
 ["API code runs .NET and browser tests", ["src/HomeOS.Api/Program.cs"], only("dotnet", "web")],
 ["Core code adds mutation testing", ["src/HomeOS.Core/Recurrence.cs"], only("dotnet", "mutation", "web")],
 ["C# tests do not run mutation testing", ["tests/HomeOS.Tests/ChoreApiTests.cs"], only("dotnet")],
 ["pilot scripts run the tool tests", ["tools/pilot/Start-Pilot.ps1"], only("tools")],
 ["tool scripts also run root lint", ["tools/check-docs.mjs"], only("legacy", "tools")],
 ["the port file a tool test reads also runs the tool tests", ["web/dev-ports.ts"], only("tools", "web")],
 ["the legacy dashboard runs legacy checks", ["server.mjs"], only("legacy")],
 ["the legacy page the preview spec reads also runs web", ["Household.html"], only("legacy", "web")],
 ["build settings run everything that builds .NET", ["Directory.Build.props"], only("dotnet", "mutation", "web")],
 ["the workflow runs everything", [".github/workflows/checks.yml"], all],
 ["the verification script runs everything", ["Verify.ps1"], all],
 ["an unrecognised path runs everything", ["new-folder/file.bin"], all],
 ["areas accumulate across files", ["server.mjs", "web/main.ts", "README.md"], only("legacy", "web")],
];

for (const [name, files, expected] of cases) {
 test(name, () => {
  // Act
  const areas = areasFor(files);

  // Assert
  assert.deepEqual(areas, expected, name + ": " + files.join(", "));
 });
}
