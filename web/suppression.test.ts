import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function suppressionIssues(source: string, path: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const comments = new Map<number, string>();
	function visit(node: ts.Node): void {
		const ranges = [
			...(ts.getLeadingCommentRanges(source, node.pos) ?? []),
			...(ts.getTrailingCommentRanges(source, node.end) ?? []),
		];
		for (const range of ranges)
			comments.set(range.pos, source.slice(range.pos, range.end));
		ts.forEachChild(node, visit);
	}
	visit(file);
	const issues: string[] = [];
	for (const [position, comment] of comments) {
		for (const directive of comment.matchAll(
			/@ts-(ignore|nocheck|expect-error)\b([^\r\n]*)/g,
		)) {
			const reason = directive[2]
				?.replace(/^\s*-+\s*/, "")
				.replace(/\*\/$/, "")
				.trim();
			if (directive[1] === "expect-error" && reason) continue;
			const line =
				file.getLineAndCharacterOfPosition(position + (directive.index ?? 0))
					.line + 1;
			issues.push(
				`${path}:${line} use a scoped TypeScript error expectation with a reason`,
			);
		}
		for (const directive of comment.matchAll(
			/\b(biome-ignore(?:-all|-start)?|eslint-disable(?:-next-line|-line)?)\b([^\r\n]*)/g,
		)) {
			const separator = directive[1]?.startsWith("biome") ? ":" : "--";
			const reason = directive[2]
				?.split(separator)
				.slice(1)
				.join(separator)
				.replace(/\*\/$/, "")
				.trim();
			if (reason) continue;
			const line =
				file.getLineAndCharacterOfPosition(position + (directive.index ?? 0))
					.line + 1;
			issues.push(`${path}:${line} give the lint suppression a reason`);
		}
	}
	return issues;
}

describe("client source suppressions", () => {
	it("flags broad ignores and missing reasons while excluding string literals", () => {
		// Arrange
		const sample = [
			"// @ts-ignore",
			"const first = illegal;",
			"// @ts-expect-error -- a synthetic invalid API payload",
			"const second = invalid;",
			'const text = "@ts-ignore";',
			"/* biome-ignore lint/suspicious/noExplicitAny */",
			"const third: any = second;",
		].join("\n");
		// Act
		const issues = suppressionIssues(sample, "example.ts");
		// Assert
		expect(
			issues,
			"The scanner should report the broad ignore and unexplained Biome suppression",
		).toEqual([
			"example.ts:1 use a scoped TypeScript error expectation with a reason",
			"example.ts:6 give the lint suppression a reason",
		]);
	});

	it("requires reasons for suppressions in Angular and browser test source", () => {
		// Arrange
		const paths = globSync(["*.ts", "src/**/*.ts", "e2e/**/*.ts"]);
		// Act
		const issues = paths.flatMap((path) =>
			suppressionIssues(readFileSync(path, "utf8"), path),
		);
		// Assert
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
