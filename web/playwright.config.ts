import { defineConfig } from "@playwright/test";
import { apiPort, webPort } from "./dev-ports.js";

const apiUrl = `http://127.0.0.1:${apiPort()}`;
const webUrl = `http://127.0.0.1:${webPort()}`;

export default defineConfig({
	testMatch: ["preview.spec.ts", "e2e/**/*.spec.ts"],
	retries: 0,
	// Hosted runs print each test's duration, so a timeout can be traced to what was slow.
	reporter: process.env.CI ? "list" : undefined,
	use: { baseURL: webUrl, channel: "chrome" },
	webServer: [
		{
			env: {
				HomeOS__Profile: "Development",
				HomeOS__Database: "",
				HomeOS__Household: "",
				// The browser specs link the synthetic Home Assistant with a pasted token.
				HomeOS__HomeAssistant__AllowManualToken: "true",
				// Override the default preview-port entries so the browser must be same-origin.
				HomeOS__AllowedOrigins__0: apiUrl,
				HomeOS__AllowedOrigins__1: `http://localhost:${apiPort()}`,
			},
			command: `dotnet run --no-build --project ../src/HomeOS.Api --urls ${apiUrl}`,
			url: `${apiUrl}/api/v1/calendar/window?day=2028-02-29`,
		},
		{ command: "npm run preview", url: webUrl },
	],
});
