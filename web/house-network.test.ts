import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const networkApis =
	/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|HttpClient|importScripts)\b|\bimport\(\s*["'\x60]https?:/;

function networkIssues(path: string, source: string): string[] {
	return source
		.split(/\r?\n/)
		.flatMap((line, index) =>
			networkApis.test(line)
				? [path + ":" + (index + 1) + " " + line.trim()]
				: [],
		);
}

describe("simulated-only 3D house", () => {
	it.each([
		["const state = toggleLight(previous, 6);", 0],
		['await fetch("/api/v1/devices/light.kitchen");', 1],
		['const socket = new WebSocket("ws://127.0.0.1:8123/api/websocket");', 1],
		["navigator.sendBeacon(endpoint, body);", 1],
		["private readonly http = inject(HttpClient);", 1],
	] as const)("flags network access in %s", (source, count) => {
		// Arrange
		const path = "src/features/house/sample.ts";
		// Act
		const issues = networkIssues(path, source);
		// Assert
		expect(
			issues,
			"Only code that can reach a device or service should be reported",
		).toHaveLength(count);
	});

	it("keeps device and Home Assistant calls out of the house feature", () => {
		// Arrange
		const paths = globSync("src/features/house/**/*.{ts,html}");
		// Act
		const issues = paths.flatMap((path) =>
			networkIssues(path, readFileSync(path, "utf8")),
		);
		// Assert
		expect(paths, "The check must scan the house feature").not.toHaveLength(0);
		expect(issues, issues.join("\n")).toEqual([]);
	});
});
