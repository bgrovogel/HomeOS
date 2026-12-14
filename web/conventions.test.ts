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

function assertionMessageIssues(source: string, path: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const issues: string[] = [];
	const assertionHelpers = new Set<string>();
	for (const statement of file.statements) {
		if (
			!ts.isImportDeclaration(statement) ||
			!ts.isStringLiteral(statement.moduleSpecifier)
		)
			continue;
		const moduleName = statement.moduleSpecifier.text;
		if (!moduleName.endsWith("/e2e/fixtures") && moduleName !== "./fixtures")
			continue;
		const bindings = statement.importClause?.namedBindings;
		if (!bindings || !ts.isNamedImports(bindings)) continue;
		for (const entry of bindings.elements) {
			if ((entry.propertyName ?? entry.name).text === "expect")
				assertionHelpers.add(entry.name.text);
		}
	}
	function visit(node: ts.Node): void {
		if (ts.isCallExpression(node)) {
			const target =
				ts.isPropertyAccessExpression(node.expression) &&
				["poll", "soft"].includes(node.expression.name.text)
					? node.expression.expression
					: node.expression;
			if (ts.isIdentifier(target) && assertionHelpers.has(target.text)) {
				const options = node.arguments[1];
				const message =
					options && ts.isObjectLiteralExpression(options)
						? options.properties.find(
								(property) =>
									ts.isPropertyAssignment(property) &&
									property.name.getText(file) === "message",
							)
						: options;
				const value =
					message && ts.isPropertyAssignment(message)
						? message.initializer
						: message;
				if (
					!value ||
					!(
						ts.isTemplateExpression(value) ||
						(ts.isStringLiteralLike(value) && value.text.trim())
					)
				) {
					const line =
						file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
					issues.push(
						`${path}:${line} give this browser assertion a failure message`,
					);
				}
			}
		}
		ts.forEachChild(node, visit);
	}
	visit(file);
	return issues;
}

describe("Playwright conventions", () => {
	it("requires meaningful assertion messages even when expect is aliased", () => {
		// Arrange
		const path = "example.spec.ts";
		const source =
			'import { expect as check } from "./e2e/fixtures";\ncheck(result).toBe(false);\ncheck.soft(label, "The tile should keep its label.").toBe("Calendar");';
		// Act
		const issues = assertionMessageIssues(source, path);
		// Assert
		expect(
			issues,
			"Only the aliased assertion without a message should fail",
		).toEqual([
			"example.spec.ts:2 give this browser assertion a failure message",
		]);
	});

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
		const issues = paths.flatMap((path) => {
			const source = readFileSync(path, "utf8");
			return [
				...fixtureIssues(source, path),
				...assertionMessageIssues(source, path),
			];
		});
		// Assert
		expect(
			paths,
			"At least one Playwright spec must be discovered",
		).not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
