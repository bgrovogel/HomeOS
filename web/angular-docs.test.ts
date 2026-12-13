import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function documentationIssues(path: string, source: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const decorators = new Set<string>();
	for (const statement of file.statements) {
		if (
			!ts.isImportDeclaration(statement) ||
			!ts.isStringLiteral(statement.moduleSpecifier) ||
			statement.moduleSpecifier.text !== "@angular/core"
		)
			continue;
		const list = statement.importClause?.namedBindings;
		if (!list || !ts.isNamedImports(list)) continue;
		for (const binding of list.elements) {
			const name = (binding.propertyName ?? binding.name).text;
			if (name === "Component" || name === "Injectable")
				decorators.add(binding.name.text);
		}
	}
	const issues: string[] = [];
	for (const statement of file.statements) {
		if (!ts.isClassDeclaration(statement)) continue;
		const decorated = ts.getDecorators(statement)?.some((decorator) => {
			const expression = decorator.expression;
			return (
				ts.isCallExpression(expression) &&
				ts.isIdentifier(expression.expression) &&
				decorators.has(expression.expression.text)
			);
		});
		if (!decorated) continue;
		for (const member of statement.members) {
			if (
				!member.name ||
				ts.isPrivateIdentifier(member.name) ||
				(ts.canHaveModifiers(member) &&
					ts
						.getModifiers(member)
						?.some(
							(modifier) =>
								modifier.kind === ts.SyntaxKind.PrivateKeyword ||
								modifier.kind === ts.SyntaxKind.ProtectedKeyword,
						))
			)
				continue;
			if (
				ts
					.getJSDocCommentsAndTags(member)
					.some(
						(doc) =>
							ts.isJSDoc(doc) &&
							(typeof doc.comment === "string"
								? doc.comment.trim()
								: doc.comment?.length),
					)
			)
				continue;
			const line =
				file.getLineAndCharacterOfPosition(member.name.getStart(file)).line + 1;
			issues.push(
				`${path}:${line} document the public Angular member ${member.name.getText(file)}`,
			);
		}
	}
	return issues;
}

describe("public Angular documentation", () => {
	it("requires a description on exposed members and allows protected template state", () => {
		// Arrange
		const source = [
			'import { Component as View } from "@angular/core";',
			"@View({}) class Calendar {",
			"  open() {}",
			"  /** Selects the date shown to the household. */",
			"  select() {}",
			"  protected readonly days = [];",
			"}",
		].join("\n");
		// Act
		const issues = documentationIssues("example.ts", source);
		// Assert
		expect(
			issues,
			"The public method without documentation should fail",
		).toEqual(["example.ts:3 document the public Angular member open"]);
	});

	it("documents exposed members in the Angular entry points", () => {
		// Arrange
		const paths = globSync(["main.ts", "src/**/*.ts"]);
		// Act
		const issues = paths.flatMap((path) =>
			documentationIssues(path, readFileSync(path, "utf8")),
		);
		// Assert
		expect(paths, "The gate must scan Angular source files").not.toHaveLength(
			0,
		);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
