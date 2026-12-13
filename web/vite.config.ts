import { defineConfig } from "vitest/config";
export default defineConfig({
	preview: { headers: { "Content-Security-Policy": "frame-ancestors 'self'" } },
	server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:5187" } },
	test: {
		include: ["*.test.ts"],
		coverage: {
			include: [
				"src/features/calendar/contract.ts",
				"src/features/calendar/calendar.ts",
			],
			thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
		},
	},
});
