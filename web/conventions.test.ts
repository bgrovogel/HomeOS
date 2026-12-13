import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function fixtureIssues(source: string, path: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	let usesFixture = false;
	const issues: string[] = [];
	for (const statement of file.statements) {
		if (
			!ts.isImportDeclaration(statement) ||
			!ts.isStringLiteral(statement.moduleSpecifier)
		)
			continue;
		const importedNames = statement.importClause?.namedBindings;
		if (!importedNames || !ts.isNamedImports(importedNames)) continue;
		const pathName = statement.moduleSpecifier.text;
		for (const element of importedNames.elements) {
			const name = (element.propertyName ?? element.name).text;
			if (pathName.endsWith("/e2e/fixtures") || pathName === "./fixtures") {
				usesFixture ||= name === "test";
			}
			if (
				pathName === "@playwright/test" &&
				(name === "test" || name === "expect")
			) {
				const line =
					file.getLineAndCharacterOfPosition(element.getStart()).line + 1;
				issues.push(
					`${path}:${line} import test and expect from the shared fixture`,
				);
			}
		}
	}
	if (!usesFixture) issues.push(`${path}:1 missing shared Playwright fixture`);
	return issues;
}

describe("Playwright conventions", () => {
	it("finds a direct import and accepts the shared fixture", () => {
		// Arrange
		const path = "example.spec.ts";
		// Act
		const bad = fixtureIssues(
			'import { test as run } from "@playwright/test";',
			path,
		);
		const good = fixtureIssues(
			'import { test, expect } from "./e2e/fixtures";',
			path,
		);
		// Assert
		expect(bad, "Direct imports bypass the browser guards").toHaveLength(2);
		expect(good, "Shared fixture imports satisfy the guard").toEqual([]);
	});

	it("requires the shared fixture in every dashboard browser spec", () => {
		// Arrange
		const paths = globSync(["*.spec.ts", "e2e/**/*.spec.ts"]);
		// Act
		const issues = paths.flatMap((path) =>
			fixtureIssues(readFileSync(path, "utf8"), path),
		);
		// Assert
		expect(
			paths,
			"At least one Playwright spec must be discovered",
		).not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
