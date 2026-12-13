import { defineConfig } from "vitest/config";

const api = process.env.HOMEOS_PREVIEW_API_URL ?? "http://127.0.0.1:5187";

export default defineConfig({
	preview: { headers: { "Content-Security-Policy": "frame-ancestors 'self'" } },
	server: { host: "127.0.0.1", proxy: { "/api": api } },
	test: {
		include: ["*.test.ts"],
		coverage: {
			include: [
				"src/features/calendar/contract.ts",
				"src/features/calendar/calendar.ts",
				"src/features/assistant/command-model.ts",
				"src/features/assistant/speech.ts",
				"src/features/house/house-model.ts",
			],
			thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
		},
	},
});
