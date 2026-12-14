import { defineConfig } from "@playwright/test";
import { apiPort, webPort } from "./dev-ports";

const apiUrl = `http://127.0.0.1:${apiPort()}`;
const webUrl = `http://127.0.0.1:${webPort()}`;

export default defineConfig({
	testMatch: ["preview.spec.ts", "e2e/**/*.spec.ts"],
	retries: 0,
	use: { baseURL: webUrl, channel: "chrome" },
	webServer: [
		{
			env: {
				HomeOS__Profile: "Development",
				HomeOS__Database: "",
				HomeOS__Household: "",
				// The preview proxy forwards the browser's own origin, which the S-M1 guard accepts only when listed.
				HomeOS__AllowedOrigins__0: webUrl,
				HomeOS__AllowedOrigins__1: `http://localhost:${webPort()}`,
			},
			command: `dotnet run --no-build --project ../src/HomeOS.Api --urls ${apiUrl}`,
			url: `${apiUrl}/api/v1/calendar/window?day=2028-02-29`,
		},
		{ command: "npm run preview", url: webUrl },
	],
});
