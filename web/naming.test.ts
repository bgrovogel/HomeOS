import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const shortNames = new Set(["_", "id", "ip", "ui", "to", "of"]);

function identifierIssues(path: string, source: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const issues: string[] = [];
	function visit(node: ts.Node): void {
		if (
			ts.isVariableDeclaration(node) ||
			ts.isParameter(node) ||
			ts.isBindingElement(node) ||
			ts.isFunctionDeclaration(node) ||
			ts.isFunctionExpression(node)
		) {
			const name = node.name;
			if (
				name &&
				ts.isIdentifier(name) &&
				name.text.length < 3 &&
				!shortNames.has(name.text.toLowerCase())
			) {
				const line =
					file.getLineAndCharacterOfPosition(name.getStart()).line + 1;
				issues.push(`${path}:${line} rename '${name.text}'`);
			}
		}
		ts.forEachChild(node, visit);
	}
	visit(file);
	return issues;
}

describe("client identifiers", () => {
	it("flags short locals and parameters and accepts protocol fields", () => {
		// Arrange
		const source =
			"const n = 1;\nconst source = { v: 2 };\nitems.map(p => p.v);\nconst { v: version, id } = source;";
		// Act
		const issues = identifierIssues("example.ts", source);
		// Assert
		expect(
			issues,
			"Only the local and lambda parameter without descriptive names should fail",
		).toEqual(["example.ts:1 rename 'n'", "example.ts:3 rename 'p'"]);
	});

	it("keeps identifiers descriptive in Angular and browser tests", () => {
		// Arrange
		const files = globSync(["*.ts", "src/**/*.ts", "e2e/**/*.ts"]);
		// Act
		const issues = files.flatMap((path) =>
			identifierIssues(path, readFileSync(path, "utf8")),
		);
		// Assert
		expect(
			files,
			"The naming gate must scan real TypeScript files",
		).not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
