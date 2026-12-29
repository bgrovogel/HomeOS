import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Every test shares one synthetic Development host, so Home Assistant state is reset in order.
test.describe.configure({ mode: "serial" });

const connection = "/api/v1/devices/connection";
const sampleServer = "http://homeassistant.test:8123";
const previewToken = "synthetic-preview-token";

async function linkSample(request: APIRequestContext, token = previewToken) {
	const response = await request.put(connection, {
		data: { url: sampleServer, token, confirmUnencryptedHttp: true },
	});
	expect(
		response.ok(),
		"The synthetic Home Assistant link should succeed",
	).toBe(true);
}

// Set HOMEOS_CAPTURE_DOCS=1 to refresh the tracker screenshots in docs/.
async function capture(page: Page, name: string) {
	if (!process.env.HOMEOS_CAPTURE_DOCS) return;
	await page.screenshot({ path: `../docs/${name}.png`, fullPage: true });
}

test.beforeEach(async ({ request }) => {
	const response = await request.delete(connection);
	expect(response.ok(), "Each test should start disconnected").toBe(true);
	await expect
		.poll(
			async () => (await (await request.get("/api/v1/devices")).json()).status,
			{
				message: "The reset should finish before the test",
			},
		)
		.toBe("disconnected");
});

test("Home Assistant links with a manual token without exposing it", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#settings");
	const card = page.getByRole("region", { name: "Home Assistant" });
	await expect(
		card.getByText("Disconnected", { exact: true }),
		"An unlinked home starts disconnected",
	).toBeVisible({ timeout: 3000 });
	// Act
	await card.getByText("Manual token", { exact: true }).click();
	await card.getByLabel("Home Assistant address").fill(sampleServer);
	await card.getByLabel("Long-lived access token").fill(previewToken);
	const confirmation = card.getByLabel(
		"Allow unencrypted HTTP on my trusted network",
	);
	await expect(confirmation, "HTTP consent starts unchecked").not.toBeChecked();
	await card.getByRole("button", { name: "Connect", exact: true }).click();
	await expect(
		card.getByRole("alert"),
		"A declined HTTP connection should explain the available options",
	).toContainText("use HTTPS or confirm unencrypted HTTP");
	await expect(
		card.getByText("Disconnected", { exact: true }),
		"Declining HTTP consent should leave Home Assistant disconnected",
	).toBeVisible();
	await confirmation.check();
	await card.getByRole("button", { name: "Connect", exact: true }).click();
	// Assert
	await expect(
		card.getByText(/^Updated /),
		"A working token should refresh the status",
	).toBeVisible();
	await expect(
		card.getByLabel("Long-lived access token"),
		"The token field should clear after saving",
	).toHaveValue("");
	await expect(
		card.getByRole("button", { name: "Link account", exact: true }),
		"A manual token connection can switch to account sign-in",
	).toBeVisible();
	await expect(confirmation, "Saving consumes HTTP consent").not.toBeChecked();
	await expect(
		card.getByText("Home Assistant connected using a manual token"),
		"Settings should identify a saved manual connection",
	).toBeVisible();
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByText("Home Assistant connected using a manual token"),
		"Devices should identify the same saved connection",
	).toBeVisible();
	await devices.getByRole("link", { name: "Manage connection" }).click();
	await expect(
		page,
		"The status shortcut should open Home Assistant Settings",
	).toHaveURL(/#settings\/home-assistant$/);
	await capture(page, "mig-15-home-assistant-linking");
	const status = await (await page.request.get("/api/v1/devices")).text();
	expect(status, "The browser must never receive the token").not.toContain(
		previewToken,
	);
	expect(
		status,
		"The browser must never receive the server address",
	).not.toContain("homeassistant.test");
	await card.getByRole("button", { name: "Disconnect" }).click();
	await expect(
		card.getByText("Disconnected", { exact: true }),
		"Disconnect returns to the unlinked state",
	).toBeVisible();
});

for (const server of [sampleServer, "https://settings-ha.test:8123"]) {
	test(`Home Assistant account sign-in through ${server === sampleServer ? "the saved default" : "an address from Settings"}`, async ({
		page,
	}) => {
		// Arrange
		await page.route(`${server}/**`, async (route) => {
			const authorize = new URL(route.request().url());
			const callback = new URL(
				authorize.searchParams.get("redirect_uri") ?? "",
			);
			callback.searchParams.set("code", "sample-code");
			callback.searchParams.set(
				"state",
				authorize.searchParams.get("state") ?? "",
			);
			await route.fulfill({
				status: 302,
				headers: { Location: callback.toString() },
			});
		});
		await page.goto("/#settings");
		const card = page.getByRole("region", { name: "Home Assistant" });
		// Act
		if (server === sampleServer) {
			await card
				.getByRole("button", { name: "Link account", exact: true })
				.click();
		} else {
			await card
				.getByText("Sign in with a Home Assistant address", { exact: true })
				.click();
			await card.getByLabel("Account sign-in address").fill(server);
			await card
				.getByRole("button", { name: "Sign in with this address" })
				.click();
		}
		// Assert
		await expect(
			card.getByText("Account linked. Check the refresh status below."),
			"The callback should report success",
		).toBeVisible();
		await expect(
			card.getByText(/^Updated /),
			"The linked account should read states",
		).toBeVisible();
		await page.reload();
		await expect(
			card.getByText("Home Assistant account linked"),
			"Account status should remain visible after the one-time message is gone",
		).toBeVisible();
		await expect(
			page,
			"The one-time result should leave the address bar",
		).toHaveURL(/\/#settings$/);
		await page.goto(
			"/api/v1/devices/account/callback?code=expired&state=unknown",
		);
		await expect(
			page.getByText("Sign-in expired or failed. Try linking again."),
			"A rejected callback should explain the failure",
		).toBeVisible({ timeout: 3000 });
	});
}

test("devices filter by search, category and availability and keep favorites on Overview", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	const search = devices.getByRole("searchbox", { name: "Filter entities" });
	// Act
	await expect(
		devices.getByText("18 of 18 states"),
		"Every synthetic state should be listed",
	).toBeVisible({ timeout: 3000 });
	await search.fill("KITCHEN");
	await expect(
		devices.getByText("1 of 18 states"),
		"Search should match the name",
	).toBeVisible();
	await search.fill("");
	await devices
		.getByRole("combobox", { name: "Entity category" })
		.selectOption({ label: "Lights · 3" });
	await expect(
		devices.getByText("3 of 18 states"),
		"The category should keep only lights",
	).toBeVisible();
	await devices.getByRole("button", { name: "Unavailable" }).click();
	await expect(
		devices.getByText("1 of 18 states"),
		"Unavailable should keep the offline light",
	).toBeVisible();
	await devices.getByRole("button", { name: "Unavailable" }).click();
	await devices
		.getByRole("button", { name: "Favorite Kitchen lights" })
		.click();
	await devices
		.getByRole("combobox", { name: "Entity category" })
		.selectOption({ label: "All categories" });
	await devices.getByRole("button", { name: "Favorite Front porch" }).click();
	await capture(page, "mig-15-devices");
	await page.reload();
	// Assert
	await expect(
		devices.getByRole("button", { name: "Unfavorite Kitchen lights" }),
		"A star should survive reload",
	).toHaveAttribute("aria-pressed", "true", { timeout: 3000 });
	await devices.getByRole("button", { name: "Favorites" }).click();
	await expect(
		devices.getByText("2 of 18 states"),
		"The favorites filter keeps starred states",
	).toBeVisible();
	await page.goto("/");
	const favorites = page.getByRole("article", { name: "Device favorites" });
	const states = page.getByRole("article", { name: "Device states" });
	await expect(
		states.getByText("3 unavailable"),
		"The overview counts unavailable states",
	).toBeVisible({ timeout: 3000 });
	await expect(
		page.getByRole("article", { name: "House & weather" }).getByText("41°F"),
		"The overview shows the weather",
	).toBeVisible();
	await capture(page, "mig-15-overview-devices");
	await favorites.getByRole("button", { name: /Kitchen lights/ }).click();
	await expect(
		search,
		"A favorite opens Devices filtered by its name",
	).toHaveValue("Kitchen lights");
	await expect(
		devices.getByText("1 of 18 states"),
		"Only the favorite should match",
	).toBeVisible();
});

test("an unreachable API can retry and a failed sync is reported as stale", async ({
	page,
	request,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) => route.abort());
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByRole("alert"),
		"An unreachable API should be explained",
	).toHaveText("Could not load devices. Try again.", { timeout: 3000 });
	await page.unroute("**/api/v1/devices");
	// Act
	await linkSample(request, "sample-offline");
	await devices.getByRole("button", { name: "Try again" }).click();
	// Assert
	await expect(
		devices.getByText("Sync failed · data may be stale"),
		"A failed Home Assistant read is stale",
	).toBeVisible();
	await expect(
		devices.getByRole("alert"),
		"The retry should clear the API error",
	).toHaveCount(0);
	await page.goto("/#settings");
	await expect(
		page
			.getByRole("region", { name: "Home Assistant" })
			.getByText("Sync failed · data may be stale"),
		"Settings shows the legacy stale status",
	).toBeVisible({ timeout: 3000 });
	await capture(page, "mig-15-sync-failed");
});

test("stale device data stays visible with the legacy warning", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "stale",
				updatedAt: "2026-12-13T18:00:00Z",
				accountLinking: false,
				entities: [
					{
						id: "id-kitchen-lights",
						name: "Kitchen lights",
						value: "on",
						group: "Lights",
						camera: false,
						native: false,
					},
				],
			},
		}),
	);
	const devices = page.getByRole("region", { name: "Devices" });
	// Act
	await page.goto("/#devices");
	// Assert
	await expect(
		devices.getByText("Sync failed · data may be stale"),
		"The stale warning should be shown",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.getByText("Kitchen lights"),
		"The last good states stay visible",
	).toBeVisible();
	await capture(page, "mig-15-devices-stale");
});

test("devices explain how to link when Home Assistant is disconnected", async ({
	page,
}) => {
	// Arrange
	const devices = page.getByRole("region", { name: "Devices" });
	// Act
	await page.goto("/#devices");
	// Assert
	await expect(
		devices.getByRole("link", { name: "Open Settings" }),
		"Disconnected devices point to Settings",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.getByRole("searchbox", { name: "Filter entities" }),
		"Search is hidden while disconnected",
	).toHaveCount(0);
});

test("Settings offers the manual token form only when the server allows it", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "disconnected",
				connectionMethod: "none",
				updatedAt: null,
				accountLinking: true,
				manualToken: false,
				entities: [],
			},
		}),
	);
	// Act
	await page.goto("/#settings");
	const card = page.getByRole("region", { name: "Home Assistant" });
	await expect(
		card.getByRole("button", { name: "Link account" }),
		"Account linking stays available",
	).toBeVisible();
	// Assert
	await expect(
		card.getByText("Manual token", { exact: true }),
		"The token form is hidden when the server refuses tokens",
	).toHaveCount(0);
});

test("a star saved before devices had identifiers is kept", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.addInitScript(() => {
		const key = "homeos.preview.deviceFavorites.v1";
		if (!localStorage.getItem(key))
			localStorage.setItem(
				key,
				'["[\\"Lights\\",\\"Kitchen lights\\",\\"\\"]"]',
			);
	});
	// Act
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByRole("button", { name: "Unfavorite Kitchen lights" }),
		"The old star should still show",
	).toHaveAttribute("aria-pressed", "true", { timeout: 3000 });
	await expect
		.poll(
			() =>
				page.evaluate(() =>
					localStorage.getItem("homeos.preview.deviceFavorites.v1"),
				),
			{ message: "The saved star should now name the device by identifier" },
		)
		.toMatch(/^\["[0-9a-f]{64}"\]$/);
});
