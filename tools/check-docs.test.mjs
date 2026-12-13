import assert from "node:assert/strict";
import { test } from "node:test";
import { linkIssues, readRepositoryFile, repositoryFiles, repositoryMap } from "./check-docs.mjs";

test("Markdown check catches a missing target and anchor and ignores fenced examples", () => {
 const files = new Map([["src/README.md", "## Public API\n<a id='details'></a>"]]);
 const input = [
  "[valid](src/README.md#public-api)",
  "[explicit](src/README.md#details)",
  "[missing](src/README.md#obsolete)",
  "[missing file](old.md)",
  "```",
  "[printed example](example.md)",
  "```",
 ].join("\n");
 assert.deepEqual(linkIssues("README.md", input, file => files.get(file)), [
  "README.md:3 broken link src/README.md#obsolete",
  "README.md:4 broken link old.md",
 ]);
});

test("repository map includes each project and flags an empty README", () => {
 const files = new Map([["web/e2e/README.md", "# Browser tests\n\nShared browser fixtures."]]);
 const result = repositoryMap(["src/Api/Api.csproj", "web/e2e/README.md"], file => files.get(file));
 assert.ok(result.issues.includes("src/Api/README.md:1 add a README with a purpose statement"), "Project documentation must describe its purpose");
 assert.match(result.markdown, /Shared browser fixtures\./, "The map uses the README's purpose statement");
});

test("repository documentation links and the generated map are current", () => {
 const files = repositoryFiles();
 const result = repositoryMap(files, readRepositoryFile);
 const issues = [...result.issues];
 for (const file of files.filter(name => name.endsWith(".md"))) {
  issues.push(...linkIssues(file, readRepositoryFile(file) ?? "", readRepositoryFile));
 }
 assert.deepEqual(issues, [], issues.join("\n"));
 assert.equal(readRepositoryFile("MAP.md")?.replaceAll("\r\n", "\n"), result.markdown, "Run node tools/check-docs.mjs --write-map to refresh MAP.md");
});

test("the pull request template keeps the required release checks", () => {
 const template = readRepositoryFile(".github/pull_request_template.md") ?? "";
 const required = [
  "Regression test",
  "Local verification",
  "Feature ownership, dependencies and code readability",
  "Validation and error handling",
  "Saved state and observable side effects",
  "Household data, secrets and log fields",
  "Keyboard, touch and accessibility",
  "Documentation and rollback",
 ];
 for (const check of required) {
  assert.ok(template.split(/\r?\n/).some(line => line.startsWith("- [ ] " + check)), "Missing pull request check for " + check);
 }
});

test("source citations reject ambiguous, moved and unchecked lines", () => {
 const files = new Map([["src/start.cs", "using System;\nbool preview = true;"]]);
 const input = [
  "[valid](src/start.cs#L2) <!-- pin: bool preview -->",
  "[moved](src/start.cs#L1) <!-- pin: bool preview -->",
  "[unreviewed](src/start.cs#L2)",
  "[ambiguous](src/start.cs#L2) and [other](src/start.cs#L1) <!-- pin: bool preview -->",
 ].join("\n");
 assert.deepEqual(linkIssues("Guide.md", input, file => files.get(file)), [
  "Guide.md:2 source citation no longer shows its pinned code",
  "Guide.md:3 source citation must have exactly one link and one pin",
  "Guide.md:4 source citation must have exactly one link and one pin",
 ]);
});

test("people and coding agents can discover the canonical instructions", () => {
 const required = [
  ["README.md", "AGENTS.md"],
  ["CLAUDE.md", "AGENTS.md"],
  ["GEMINI.md", "AGENTS.md"],
  [".github/copilot-instructions.md", "../AGENTS.md"],
  ...["STANDARDS.md", "TESTING.md", "ENGINEERING.md", "MIGRATION.md", "MAP.md"].map(file => ["AGENTS.md", file]),
 ];
 for (const [file, target] of required) {
  assert.ok(readRepositoryFile(file)?.includes("](" + target + ")"), file + " must link to " + target);
 }
});
