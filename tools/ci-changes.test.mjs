import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { areasFor, mutationScope, removesLines } from "./ci-changes.mjs";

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

test("mutation testing covers only the changed core files", () => {
 // Arrange
 const files = ["src/HomeOS.Core/CommandInterpreter.cs", "src/HomeOS.Api/Program.cs", "README.md", "tests/HomeOS.Tests/CommandApiTests.cs"];
 // Act
 const scope = mutationScope(files);
 // Assert
 assert.deepEqual(scope, ["**/CommandInterpreter.cs"], "other Core files have nothing new to prove");
});

test("a change to how mutation testing is run covers everything", () => {
 // Arrange
 const changes = [["Verify.ps1", "src/HomeOS.Core/Money.cs"], ["Directory.Build.props"], ["README.md"], []];
 // Act
 const scopes = changes.map(mutationScope);
 // Assert
 assert.deepEqual(scopes, [[], [], [], []], "an empty scope means every file");
});

test("a changed or removed test line brings back the full mutation run", () => {
 // Arrange
 const added = "12\t0\ttests/HomeOS.Tests/MoneyTests.cs\0";
 const edits = ["3\t1\ttests/HomeOS.Tests/MoneyTests.cs\0", "0\t40\ttests/HomeOS.Tests/OldTests.cs\0", "-\t-\ttests/HomeOS.Tests/sample.bin\0"];
 // Act
 const kept = removesLines(added);
 const weakened = edits.map(removesLines);
 // Assert
 assert.equal(kept, false, "added tests cannot hide a gap elsewhere");
 assert.deepEqual(weakened, [true, true, true], "a removed assertion can leave another file untested");
});

test("test edits are seen when the helper runs from the test folder", () => {
 // Arrange
 const repo = mkdtempSync(join(tmpdir(), "homeos-scope-"));
 const git = (...args) => execFileSync("git", ["-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", ...args], { cwd: repo });
 const write = (file, text) => writeFileSync(join(repo, file), text);
 mkdirSync(join(repo, "src/HomeOS.Core"), { recursive: true });
 mkdirSync(join(repo, "tests/HomeOS.Tests"), { recursive: true });
 write("src/HomeOS.Core/Money.cs", "one\n");
 write("tests/HomeOS.Tests/MoneyTests.cs", "check\nanother check\n");
 git("init", "-q");
 git("add", "-A");
 git("commit", "-qm", "base");
 write("src/HomeOS.Core/Money.cs", "two\n");
 write("tests/HomeOS.Tests/MoneyTests.cs", "check\n");
 git("commit", "-qam", "change");
 try {
  // Act
  const scope = execFileSync(process.execPath, [resolve("tools/ci-changes.mjs"), "--mutation-scope", "HEAD^1"], { cwd: join(repo, "tests/HomeOS.Tests"), encoding: "utf8" });
  // Assert
  assert.equal(scope, "", "a removed check brings back the full run");
 } finally {
  rmSync(repo, { recursive: true, force: true });
 }
});
