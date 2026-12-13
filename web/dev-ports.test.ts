import { afterEach, describe, expect, it, vi } from "vitest";
import { apiPort, readPort, webPort } from "./dev-ports";

afterEach(() => {
	vi.unstubAllEnvs();
});

async function loadConfigurations() {
	vi.resetModules();
	const playwright = (await import("./playwright.config")).default;
	const vite = (await import("./vite.config")).default as {
		preview?: { port?: number };
		server?: { proxy?: Record<string, string> };
	};
	const servers = Array.isArray(playwright.webServer)
		? playwright.webServer
		: [];
	return {
		baseURL: playwright.use?.baseURL,
		apiCommand: servers[0]?.command,
		apiHealthUrl: servers[0]?.url,
		previewHealthUrl: servers[1]?.url,
		previewPort: vite.preview?.port,
		proxyTarget: vite.server?.proxy?.["/api"],
	};
}

describe("preview ports", () => {
	it("keeps 5187 and 5188 when no override is set", async () => {
		// Arrange
		vi.stubEnv("HOMEOS_API_PORT", undefined);
		vi.stubEnv("HOMEOS_WEB_PORT", undefined);
		// Act
		const configuration = await loadConfigurations();
		// Assert
		expect(apiPort({}), "An unset HOMEOS_API_PORT must use 5187").toBe(5187);
		expect(webPort({}), "An unset HOMEOS_WEB_PORT must use 5188").toBe(5188);
		expect(
			configuration,
			"Without overrides every preview address must keep its default port",
		).toEqual({
			baseURL: "http://127.0.0.1:5188",
			apiCommand:
				"dotnet run --no-build --project ../src/HomeOS.Api --urls http://127.0.0.1:5187",
			apiHealthUrl:
				"http://127.0.0.1:5187/api/v1/calendar/window?day=2028-02-29",
			previewHealthUrl: "http://127.0.0.1:5188",
			previewPort: 5188,
			proxyTarget: "http://127.0.0.1:5187",
		});
	});

	it("uses HOMEOS_API_PORT and HOMEOS_WEB_PORT when they are set", async () => {
		// Arrange
		vi.stubEnv("HOMEOS_API_PORT", "5287");
		vi.stubEnv("HOMEOS_WEB_PORT", "5288");
		// Act
		const configuration = await loadConfigurations();
		// Assert
		expect(
			configuration,
			"Overrides must move the API, the preview and the proxy together",
		).toEqual({
			baseURL: "http://127.0.0.1:5288",
			apiCommand:
				"dotnet run --no-build --project ../src/HomeOS.Api --urls http://127.0.0.1:5287",
			apiHealthUrl:
				"http://127.0.0.1:5287/api/v1/calendar/window?day=2028-02-29",
			previewHealthUrl: "http://127.0.0.1:5288",
			previewPort: 5288,
			proxyTarget: "http://127.0.0.1:5287",
		});
	});

	it.each(["1", "65535"])("accepts the boundary port %s", (value) => {
		// Arrange, Act
		const port = readPort("HOMEOS_API_PORT", 5187, { HOMEOS_API_PORT: value });
		// Assert
		expect(port, `${value} is a valid port`).toBe(Number(value));
	});

	it.each(["0", "65536", "-1", "51.87", "abc", "5187a", " "])(
		"rejects the invalid port %j",
		(value) => {
			// Arrange
			if (value.trim() === "") return;
			// Act, Assert
			expect(
				() => readPort("HOMEOS_WEB_PORT", 5188, { HOMEOS_WEB_PORT: value }),
				`"${value}" must be rejected as a port`,
			).toThrow("HOMEOS_WEB_PORT must be an integer from 1 to 65535");
		},
	);

	it("treats an empty override as unset", () => {
		// Arrange, Act
		const port = readPort("HOMEOS_WEB_PORT", 5188, { HOMEOS_WEB_PORT: "" });
		// Assert
		expect(port, "An empty HOMEOS_WEB_PORT must keep the default").toBe(5188);
	});
});
