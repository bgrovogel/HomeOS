import { globSync, readFileSync } from "node:fs";
import { posix as path } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function layerOf(file: string): string | undefined {
	return /^src\/(core|shared|features\/[^/]+)\//.exec(file)?.[1];
}

function layerIssues(file: string, source: string): string[] {
	const detectedLayer = layerOf(file);
	if (!detectedLayer) return [];
	const layer = detectedLayer;
	const syntax = ts.createSourceFile(
		file,
		source,
		ts.ScriptTarget.Latest,
		true,
	);
	const issues: string[] = [];
	function visit(node: ts.Node): void {
		let reference: ts.Node | undefined;
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
			reference = node.moduleSpecifier;
		if (
			ts.isCallExpression(node) &&
			node.expression.kind === ts.SyntaxKind.ImportKeyword
		)
			reference = node.arguments[0];
		if (
			reference &&
			ts.isStringLiteralLike(reference) &&
			reference.text.startsWith(".")
		) {
			const destination = path.normalize(
				path.join(path.dirname(file), reference.text),
			);
			const target = layerOf(destination);
			const allowed =
				target === layer ||
				(layer === "shared" && target === "core") ||
				(layer.startsWith("features/") &&
					(target === "core" || target === "shared"));
			if (!allowed) {
				const line =
					syntax.getLineAndCharacterOfPosition(reference.getStart(syntax))
						.line + 1;
				issues.push(`${file}:${line} ${layer} cannot depend on ${destination}`);
			}
		}
		ts.forEachChild(node, visit);
	}
	visit(syntax);
	return issues;
}

describe("Angular dependencies", () => {
	it.each([
		[
			"src/core/clock.ts",
			'import { agenda } from "../features/calendar/view";',
			false,
		],
		[
			"src/core/clock.ts",
			'import { formats } from "../shared/formats";',
			false,
		],
		[
			"src/shared/widget.ts",
			'export { agenda } from "../features/calendar/view";',
			false,
		],
		[
			"src/features/calendar/view.ts",
			'const module = import("../profiles/view");',
			false,
		],
		[
			"src/features/calendar/view.ts",
			'import { router } from "../../../main";',
			false,
		],
		[
			"src/features/calendar/view.ts",
			'import { hosting } from "../../core/hosting";',
			true,
		],
		[
			"src/features/calendar/view.ts",
			'import { editor } from "./editor";',
			true,
		],
		["src/shared/time.ts", 'import { hosting } from "../core/hosting";', true],
		["main.ts", 'import { agenda } from "./src/features/calendar/view";', true],
	] as const)("enforces the layer of %s for %s", (file, source, valid) => {
		// Arrange
		const count = valid ? 0 : 1;
		// Act
		const issues = layerIssues(file, source);
		// Assert
		expect(
			issues,
			"Only a feature's own files and lower layers should be reachable",
		).toHaveLength(count);
	});

	it("checks every file in the Angular layers", () => {
		// Arrange
		const paths = globSync("src/**/*.ts").map((file) =>
			file.replaceAll("\\", "/"),
		);
		// Act
		const issues = paths.flatMap((file) =>
			layerIssues(file, readFileSync(file, "utf8")),
		);
		// Assert
		expect(
			paths,
			"The gate must find the Angular layer files",
		).not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
