import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|(?:rgb|hsl|oklch|hwb|lab|lch|color)\s*\(/;
const THEME_SELECTOR =
	/\[data-theme\b|\[data-palette\b|prefers-color-scheme|main\[data-theme/;
const REFERENCE_TOKEN = /var\(\s*--hos-ref-/;
const LEGACY_THEME_VARIABLE =
	/var\(\s*--(?:page|text|muted|accent|button|button-text|secondary|surface|border|error)\b/;

const TOKEN_LAYER_FILES = new Set([
	"src/core/theme/tokens.css",
	"src/core/theme/legacy-shim.css",
	"src/core/theme/fonts.css",
]);

const LEGACY_HEX_ALLOWLIST = new Set([
	"src/features/assistant/assistant.css",
	"src/features/calendar/agenda.css",
	"src/features/calendar/editor.css",
	"src/features/cameras/camera-wall.css",
	"src/features/house/house.css",
]);

const LEGACY_THEME_SELECTOR_ALLOWLIST = new Set([
	"src/features/house/house.css",
]);

const LEGACY_VARIABLE_ALLOWLIST = new Set([
	"style.css",
	"src/features/assistant/assistant.css",
	"src/features/calendar/agenda.css",
	"src/features/calendar/editor.css",
	"src/features/cameras/camera-wall.css",
	"src/features/cameras/camera-widget.css",
	"src/features/cameras/local-camera-layout.css",
	"src/features/house/house.css",
	"src/features/meals/meals.css",
	"src/features/profiles/profiles.css",
]);

function lineIssues(
	path: string,
	source: string,
	pattern: RegExp,
	message: string,
): string[] {
	const issues: string[] = [];
	for (const [index, line] of source.split(/\r?\n/).entries()) {
		if (pattern.test(line)) issues.push(`${path}:${index + 1} ${message}`);
	}
	return issues;
}

function cssFiles(): string[] {
	return globSync(["style.css", "src/**/*.css"]).map((file) =>
		file.replaceAll("\\", "/"),
	);
}

describe("theme colour conventions", () => {
	it("flags raw hex in a component stylesheet sample and accepts a token sample", () => {
		// Arrange
		const bad = ".chip { background: #ffe19d; }\n";
		const good = ".chip { background: var(--hos-accent-soft); }\n";
		// Act
		const badIssues = lineIssues(
			"src/features/calendar/chip.css",
			bad,
			HEX_OR_FUNCTIONAL_COLOR,
			"raw colour is not allowed in component styles",
		);
		const goodIssues = lineIssues(
			"src/features/calendar/chip.css",
			good,
			HEX_OR_FUNCTIONAL_COLOR,
			"raw colour is not allowed in component styles",
		);
		// Assert
		expect(
			badIssues,
			"A raw hex colour in component CSS should fail the convention",
		).toEqual([
			"src/features/calendar/chip.css:1 raw colour is not allowed in component styles",
		]);
		expect(
			goodIssues,
			"A semantic token reference should satisfy the colour convention",
		).toEqual([]);
	});

	it("flags a theme selector in a component stylesheet sample", () => {
		// Arrange
		const bad =
			':host-context(main[data-theme="light"]) { color: var(--hos-text); }\n';
		const good = ":host { color: var(--hos-text); }\n";
		// Act
		const badIssues = lineIssues(
			"src/features/house/plan.css",
			bad,
			THEME_SELECTOR,
			"theme selectors belong in the token layer",
		);
		const goodIssues = lineIssues(
			"src/features/house/plan.css",
			good,
			THEME_SELECTOR,
			"theme selectors belong in the token layer",
		);
		// Assert
		expect(
			badIssues,
			"A data-theme selector in component CSS should fail the convention",
		).toHaveLength(1);
		expect(
			goodIssues,
			"Component CSS without theme selectors should pass",
		).toEqual([]);
	});

	it("keeps raw colours inside the token layer or the shrinking legacy allowlist", () => {
		// Arrange
		const files = cssFiles();
		// Act
		const issues = files.flatMap((file) => {
			if (TOKEN_LAYER_FILES.has(file) || LEGACY_HEX_ALLOWLIST.has(file))
				return [];
			return lineIssues(
				file,
				readFileSync(file, "utf8"),
				HEX_OR_FUNCTIONAL_COLOR,
				"raw colour is not allowed in component styles",
			);
		});
		const unusedAllowlist = [...LEGACY_HEX_ALLOWLIST].filter((file) => {
			try {
				return !HEX_OR_FUNCTIONAL_COLOR.test(readFileSync(file, "utf8"));
			} catch {
				return true;
			}
		});
		// Assert
		expect(
			files,
			"The colour gate must scan dashboard stylesheets",
		).not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
		expect(
			unusedAllowlist,
			"Remove allowlist entries after a file no longer uses raw colours",
		).toEqual([]);
	});

	it("keeps theme selectors out of component stylesheets", () => {
		// Arrange
		const files = cssFiles();
		// Act
		const issues = files.flatMap((file) => {
			if (
				TOKEN_LAYER_FILES.has(file) ||
				LEGACY_THEME_SELECTOR_ALLOWLIST.has(file)
			)
				return [];
			return lineIssues(
				file,
				readFileSync(file, "utf8"),
				THEME_SELECTOR,
				"theme selectors belong in the token layer",
			);
		});
		// Assert
		expect(issues, issues.join("\n")).toEqual([]);
	});

	it("keeps reference tokens out of component stylesheets", () => {
		// Arrange
		const files = cssFiles().filter((file) => !TOKEN_LAYER_FILES.has(file));
		// Act
		const issues = files.flatMap((file) =>
			lineIssues(
				file,
				readFileSync(file, "utf8"),
				REFERENCE_TOKEN,
				"components must not read --hos-ref-* tokens",
			),
		);
		// Assert
		expect(issues, issues.join("\n")).toEqual([]);
	});

	it("records remaining legacy variable use and fails when the allowlist is stale", () => {
		// Arrange
		const files = cssFiles();
		// Act
		const unexpected = files.flatMap((file) => {
			if (TOKEN_LAYER_FILES.has(file) || LEGACY_VARIABLE_ALLOWLIST.has(file))
				return [];
			return lineIssues(
				file,
				readFileSync(file, "utf8"),
				LEGACY_THEME_VARIABLE,
				"legacy theme variables must stay on the shrinking allowlist",
			);
		});
		const unusedAllowlist = [...LEGACY_VARIABLE_ALLOWLIST].filter((file) => {
			try {
				return !LEGACY_THEME_VARIABLE.test(readFileSync(file, "utf8"));
			} catch {
				return true;
			}
		});
		// Assert
		expect(unexpected, unexpected.join("\n")).toEqual([]);
		expect(
			unusedAllowlist,
			"Remove allowlist entries after a file stops using legacy theme variables",
		).toEqual([]);
	});
});

describe("theme layer and import rules", () => {
	it("declares the HomeOS cascade layers in order", () => {
		// Arrange
		const tokens = readFileSync("src/core/theme/tokens.css", "utf8");
		// Act
		const declaration =
			/@layer\s+hos-tokens\s*,\s*hos-base\s*,\s*hos-components\s*;/.test(
				tokens,
			);
		// Assert
		expect(
			declaration,
			"tokens.css should declare @layer hos-tokens, hos-base, hos-components",
		).toBe(true);
	});

	it("loads theme styles before the legacy global stylesheet", () => {
		// Arrange
		const angular = JSON.parse(readFileSync("angular.json", "utf8")) as {
			projects: {
				homeos: { architect: { build: { options: { styles: string[] } } } };
			};
		};
		// Act
		const styles = angular.projects.homeos.architect.build.options.styles;
		// Assert
		expect(
			styles,
			"The production stylesheet order should start with theme assets",
		).toEqual([
			"src/core/theme/fonts.css",
			"src/core/theme/tokens.css",
			"src/core/theme/legacy-shim.css",
			"style.css",
		]);
	});

	it("keeps ThemeService imports inside core theme and the app entry point", () => {
		// Arrange
		const files = globSync(["main.ts", "src/**/*.ts"]).map((file) =>
			file.replaceAll("\\", "/"),
		);
		const allowed = /^(?:main\.ts|src\/core\/theme\/)/;
		// Act
		const issues = files.flatMap((file) => {
			if (allowed.test(file)) return [];
			const source = readFileSync(file, "utf8");
			const issuesForFile: string[] = [];
			for (const [index, line] of source.split(/\r?\n/).entries()) {
				if (
					/from\s+["'].*core\/theme\//.test(line) ||
					/from\s+["']\.\/theme-/.test(line)
				) {
					issuesForFile.push(
						`${file}:${index + 1} only the app entry and theme core may import ThemeService`,
					);
				}
			}
			return issuesForFile;
		});
		// Assert
		expect(issues, issues.join("\n")).toEqual([]);
	});

	it("ships the token catalog and contrast contract beside the theme core", () => {
		// Arrange
		const tokens = JSON.parse(
			readFileSync("src/core/theme/theme-tokens.v1.json", "utf8"),
		) as { schemaVersion: number; tokens: { key: string }[] };
		const pairs = JSON.parse(
			readFileSync("src/core/theme/contrast-pairs.v1.json", "utf8"),
		) as { schemaVersion: number; pairs: { id: string }[] };
		// Act
		const tokenCount = tokens.tokens.length;
		const pairCount = pairs.pairs.length;
		// Assert
		expect(tokens.schemaVersion, "The token catalog should be format 1").toBe(
			1,
		);
		expect(
			tokenCount,
			"The catalog should list the 50 semantic colour tokens",
		).toBe(50);
		expect(
			pairs.schemaVersion,
			"The contrast contract should be format 1",
		).toBe(1);
		expect(pairCount, "The contrast contract should list 61 pairs").toBe(61);
	});
});
