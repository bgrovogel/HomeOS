import { defineConfig } from "@playwright/test";

const api = "http://127.0.0.1:5287";
const web = "http://127.0.0.1:5288";

export default defineConfig({
	testMatch: ["preview.spec.ts", "e2e/**/*.spec.ts"],
	retries: 0,
	use: { baseURL: web, channel: "chrome" },
	webServer: [
		{
			env: {
				HomeOS__Profile: "Development",
				HomeOS__Database: "",
				HomeOS__Household: "",
			},
			command: `dotnet run --no-build --project ../src/HomeOS.Api --urls ${api}`,
			url: `${api}/api/v1/calendar/window?day=2028-02-29`,
		},
		{
			command:
				"npm exec -- vite preview --outDir dist/browser --host 127.0.0.1 --port 5288 --strictPort",
			url: web,
			env: { HOMEOS_PREVIEW_API_URL: api },
		},
	],
});
