import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HEX_OR_FUNCTIONAL_COLOR =
	/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|(?<![\w-])(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch|color)\s*\(/gi;
// Whole words only, so white-space, .gold and var(--red) are not colours.
const NAMED_COLOR = new RegExp(
	`(?<![\\w.#-])(?:${"aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" ").join("|")})(?![\\w-])`,
	"gi",
);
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

// Raw colours each unmigrated file still holds. The counts only go down.
const LEGACY_COLOR_COUNTS = new Map([
	["src/features/assistant/assistant.css", 3],
]);

const LEGACY_THEME_SELECTOR_ALLOWLIST = new Set<string>([]);

const LEGACY_VARIABLE_ALLOWLIST = new Set([
	"style.css",
	"src/features/assistant/assistant.css",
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

// Each pattern captures, as its last matching group, text that can set a colour.
const MARKUP_STYLES = [
	/<style[^>]*>([\s\S]*?)<\/style>/gi,
	/(?<![\w.-])style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
	/\[style[\w.-]*\]\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
];
// Comments and strings are read whole, so a bracket inside either is not counted.
const TOKEN =
	/\/\*[\s\S]*?\*\/|\/\/[^\n]*|`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[[\](){}]|[,;]/g;

/** Every string in the value of a `styles` or `style` property, whatever surrounds it. */
function propertyStrings(source: string) {
	const spans: [number, number][] = [];
	for (const property of source.matchAll(/\bstyles?\s*:/g)) {
		const value = new RegExp(TOKEN);
		value.lastIndex = property.index + property[0].length;
		let depth = 0;
		for (let token = value.exec(source); token; token = value.exec(source)) {
			const [text] = token;
			if (/^["'`]/.test(text))
				spans.push([token.index + 1, token.index + text.length - 1]);
			else if ("[({".includes(text)) depth++;
			else if ("])}".includes(text)) depth--;
			// The value ends where its property does.
			if (depth < 0 || (depth === 0 && (text === "," || text === ";"))) break;
		}
	}
	return spans;
}

/** Blanks everything but style text, keeping line breaks so failures name a line. */
function styleText(path: string, source: string): string {
	if (path.endsWith(".css")) return source;
	const kept = source.replace(/[^\n]/g, " ").split("");
	const spans = path.endsWith(".ts") ? propertyStrings(source) : [];
	for (const pattern of MARKUP_STYLES) {
		for (const match of source.matchAll(
			new RegExp(pattern, `${pattern.flags}d`),
		)) {
			const group = match.findLastIndex((text) => text !== undefined);
			spans.push(match.indices?.[group] ?? [0, 0]);
		}
	}
	for (const [start, end] of spans) {
		for (let index = start; index < end; index++)
			kept[index] = source[index] ?? " ";
		if (kept[end] === " ") kept[end] = ";";
	}
	const text = kept.join("");
	// A bound style holds an expression, where the colour is a quoted word.
	return path.endsWith(".css")
		? text
		: text.replace(/(^|;|\s)'([a-z]+)'/gi, "$1:$2;");
}

/** Named colours count only in declaration values, never in selectors. */
function rawColors(path: string, source: string) {
	const styles = styleText(path, source).replace(
		/\/\*[\s\S]*?\*\//g,
		(comment) => comment.replace(/[^\n]/g, " "),
	);
	const found: { offset: number; color: string }[] = [];
	for (const match of styles.matchAll(HEX_OR_FUNCTIONAL_COLOR))
		found.push({ offset: match.index, color: match[0] });
	for (const value of styles.matchAll(/:([^;{}]*)(?=[;}"'`]|$)/g))
		for (const match of (value[1] ?? "").matchAll(NAMED_COLOR))
			found.push({ offset: value.index + 1 + match.index, color: match[0] });
	return found
		.sort((left, right) => left.offset - right.offset)
		.map(({ offset, color }) => ({
			line: styles.slice(0, offset).split("\n").length,
			color,
		}));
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
		const badFound = rawColors("src/features/calendar/chip.css", bad);
		const goodFound = rawColors("src/features/calendar/chip.css", good);
		// Assert
		expect(badFound, "A raw hex colour should fail the convention").toEqual([
			{ line: 1, color: "#ffe19d" },
		]);
		expect(goodFound, "A token reference should satisfy it").toEqual([]);
	});

	it.each([
		["a.css", ".a { color: rgba(255, 0, 0, .5); }"],
		["a.css", ".a { color: hsla(0, 100%, 50%, .5); }"],
		["a.css", ".a { color: RGB(255 0 0); }"],
		["a.css", ".a { color: red; }"],
		["a.css", ".a { border: 1px solid White; }"],
		["a.ts", '@Component({ styles: ":host { color: #ff0000 }" })'],
		["a.ts", "@Component({ styles: [`.a { color: red; }`] })"],
		["a.html", "<style>.a { color: #ff0000 }</style>"],
		["a.html", '<p style="color: #ff0000">x</p>'],
		[
			"a.ts",
			'@Component({ styles: [":host([hidden]) {}", ".a { color: red; }"] })',
		],
		["a.ts", '@Component({ template: `<p style="color: red">x</p>` })'],
		["a.ts", '@Component({ host: { style: "color: red" } })'],
		["a.html", "<p style='color: red'>x</p>"],
		["a.html", "<STYLE>.a { color: red }</STYLE>"],
		["a.html", "<p [style.color]=\"'red'\">x</p>"],
		["a.ts", "@Component({ styles: [shared, '.a{color:#ff0000}'] })"],
		["a.ts", "@Component({ styles: [ /* [base] */ '.a{color:#ff0000}' ] })"],
		["a.ts", "@Component({ styles: [\n// ] base\n'.a{color:#ff0000}'] })"],
		[
			"a.ts",
			"@Component({ styles: ['.a::after{content:\\'x\\'} .b{color:red}'] })",
		],
		["a.ts", "@Component({ styles: ['.a{}' + '.b{color:red}'] })"],
		["a.ts", "@Component({ styles: [theme[0], '.a{color:red}'] })"],
	])("finds the raw colour in %s: %s", (path, source) => {
		// Act
		const found = rawColors(path, source);
		// Assert
		expect(
			found,
			"Every way of writing a raw colour should count",
		).toHaveLength(1);
	});

	it.each([
		["a.css", ".a { white-space: nowrap; color: currentColor; }"],
		["a.css", ".tone-red:hover .gold { background: transparent; }"],
		["a.css", ".a { color: var(--hos-red); }"],
		["a.ts", 'const label = "red #ff0000";'],
		["a.html", "<p>Paint the fence red</p>"],
	])("leaves %s alone: %s", (path, source) => {
		// Act
		const found = rawColors(path, source);
		// Assert
		expect(found, "Text that sets no colour should not count").toEqual([]);
	});

	it("reports the line a raw colour is on", () => {
		// Act
		const found = rawColors("a.html", '<p>x</p>\n<p style="color: red">y</p>');
		// Assert
		expect(found, "A failure should point at the line to fix").toEqual([
			{ line: 2, color: "red" },
		]);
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

	it("keeps raw colours inside the token layer or the shrinking legacy counts", () => {
		// Arrange
		const files = globSync(["style.css", "*.html", "src/**/*.{css,html,ts}"])
			.map((file) => file.replaceAll("\\", "/"))
			.filter((file) => !TOKEN_LAYER_FILES.has(file));

		// Act
		const found = new Map(
			files.map((file) => [file, rawColors(file, readFileSync(file, "utf8"))]),
		);
		const issues = [
			...new Set([...found.keys(), ...LEGACY_COLOR_COUNTS.keys()]),
		]
			.map((file) => [file, found.get(file) ?? []] as const)
			.filter(
				([file, colors]) =>
					colors.length !== (LEGACY_COLOR_COUNTS.get(file) ?? 0),
			)
			.flatMap(([file, colors]) =>
				colors.length
					? colors.map(
							({ line, color }) => `${file}:${line} raw colour ${color}`,
						)
					: [`${file} no longer has raw colours; remove its count`],
			);

		// Assert
		expect(files, "The colour gate must scan stylesheets").toContain(
			"style.css",
		);
		expect(
			issues,
			`Use a token for a new colour; lower the count when one is removed\n${issues.join("\n")}`,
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
