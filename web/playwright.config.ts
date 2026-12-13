import { defineConfig } from "@playwright/test";
export default defineConfig({
	testMatch: ["preview.spec.ts", "e2e/**/*.spec.ts"],
	retries: 0,
	use: { baseURL: "http://127.0.0.1:5188", channel: "chrome" },
	webServer: [
		{
			env: {
				HomeOS__Profile: "Development",
				HomeOS__Database: "",
				HomeOS__Household: "",
			},
			command:
				"dotnet run --no-build --project ../src/HomeOS.Api --urls http://127.0.0.1:5187",
			url: "http://127.0.0.1:5187/api/v1/calendar/window?day=2028-02-29",
		},
		{ command: "npm run preview", url: "http://127.0.0.1:5188" },
	],
});
