import { defineConfig } from "vitest/config";
import { apiPort, webPort } from "./dev-ports";

const apiTarget = `http://127.0.0.1:${apiPort()}`;

export default defineConfig({
	preview: {
		port: webPort(),
		strictPort: true,
		headers: { "Content-Security-Policy": "frame-ancestors 'self'" },
		proxy: { "/api": apiTarget },
	},
	server: { host: "127.0.0.1", proxy: { "/api": apiTarget } },
	test: {
		include: ["*.test.ts"],
		coverage: {
			include: [
				"src/features/calendar/contract.ts",
				"src/features/calendar/calendar.ts",
				"src/features/assistant/command-model.ts",
				"src/features/assistant/speech.ts",
				"src/features/devices/device-model.ts",
				"src/features/house/house-model.ts",
			],
			thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
		},
	},
});
