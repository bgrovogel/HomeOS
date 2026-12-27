import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.describe.configure({ mode: "serial" });

const connection = "/api/v1/devices/connection";
const sampleServer = "http://homeassistant.test:8123";
const previewToken = "synthetic-preview-token";

const VIEWPORTS = [
	{ name: "desktop", width: 1600, height: 1000 },
	{ name: "wall", width: 1280, height: 800 },
	{ name: "phone", width: 430, height: 932 },
] as const;

async function seedTheme(page: Page, mode: "light" | "dark") {
	await page.addInitScript((value) => {
		localStorage.setItem(
			"homeos.appearance.v1",
			JSON.stringify({ schemaVersion: 1, mode: value }),
		);
	}, mode);
}

async function expectTouchTarget(control: Locator, label: string) {
	const box = await control.boundingBox();
	expect(
		box?.height,
		`${label} should be at least 44 CSS pixels tall`,
	).toBeGreaterThanOrEqual(44);
	expect(
		box?.width,
		`${label} should be at least 44 CSS pixels wide`,
	).toBeGreaterThanOrEqual(44);
}

async function expectNoHorizontalOverflow(page: Page, label: string) {
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <=
				document.documentElement.clientWidth,
		),
		`${label} should not overflow horizontally`,
	).toBe(true);
}

async function linkSample(request: APIRequestContext) {
	const response = await request.put(connection, {
		data: {
			url: sampleServer,
			token: previewToken,
			confirmUnencryptedHttp: true,
		},
	});
	expect(
		response.ok(),
		"The synthetic Home Assistant link should succeed",
	).toBe(true);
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

test("Devices uses the Direction D heading, summary, filters and entity cards", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByRole("heading", { level: 1, name: "Devices" }),
		"Devices should present the Direction D heading",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.locator(".summary"),
		"The header should summarise the Home Assistant state count",
	).toContainText("18 states");
	await expect(
		devices.getByText(/refreshed|Synced/),
		"The header should show the refreshed time",
	).toBeVisible();
	await expect(
		devices.getByText("Home Assistant connected using a manual token"),
		"Devices should keep the connection-method line",
	).toBeVisible();
	await expect(
		devices.getByRole("link", { name: "Manage connection" }),
		"Devices should keep the Manage connection shortcut",
	).toBeVisible();
	await expect(
		devices.getByText("Device states are read-only here."),
		"Devices should keep the read-only explanation",
	).toBeVisible();
	await expect(
		devices.getByRole("searchbox", { name: "Filter entities" }),
		"Devices should keep entity search",
	).toBeVisible();
	await expect(
		devices.getByRole("combobox", { name: "Entity category" }),
		"Devices should keep the category select",
	).toBeVisible();
	await expect(
		devices.getByRole("button", { name: "All", exact: true }),
		"Devices should keep category chips",
	).toBeVisible();
	await expect(
		devices.getByRole("button", { name: /Favorites/ }),
		"Devices should keep the Favorites chip",
	).toBeVisible();
	await expect(
		devices.locator("[data-entity-card]"),
		"Every synthetic state should render as a Direction D card",
	).toHaveCount(18);
	await expect(
		devices.getByText("Living room TV"),
		"Media states should stay visible",
	).toBeVisible();
	await expect(
		devices.locator("[data-unavailable]"),
		"Unavailable entities should use the dashed treatment",
	).toHaveCount(3);
});

test("Devices keeps favorites, Overview glance cards and Open devices targets", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByText("Kitchen lights"),
		"Linked devices should finish loading before starring",
	).toBeVisible({ timeout: 3000 });
	// Act
	await devices
		.getByRole("button", { name: "Favorite Kitchen lights" })
		.click();
	await page.goto("/");
	const favorites = page.getByRole("article", { name: "Device favorites" });
	const states = page.getByRole("article", { name: "Device states" });
	const openFavorites = favorites.getByRole("link", { name: "Open devices" });
	const openStates = states.getByRole("link", { name: "Open devices" });
	// Assert
	await expect(
		states.getByText("3 unavailable"),
		"The Overview Device states card should keep its unavailable count",
	).toBeVisible({ timeout: 3000 });
	await expect(
		favorites.getByRole("button", { name: /Kitchen lights/ }),
		"The Overview favorites glance card should list the starred entity",
	).toBeVisible();
	await expectTouchTarget(openFavorites, "Device favorites Open devices");
	await expectTouchTarget(openStates, "Device states Open devices");
});

test("Devices shows stale, empty, loading and error recovery states", async ({
	page,
	request,
}) => {
	// Arrange
	await page.goto("/#devices");
	const empty = page.getByRole("region", { name: "Devices" });
	await expect(
		empty.getByRole("link", { name: "Open Settings" }),
		"Disconnected Devices should still point to Settings",
	).toBeVisible({ timeout: 3000 });
	await page.route("**/api/v1/devices", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1500));
		await route.continue();
	});
	await page.reload();
	await expect(
		page.getByText(/Reading|Loading|Checking/),
		"Devices should explain the loading state",
	).toBeVisible({ timeout: 1000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) => route.abort());
	await page.reload();
	await expect(
		page.getByRole("alert"),
		"An unreachable API should stay recoverable",
	).toContainText("Could not load devices", { timeout: 3000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "stale",
				updatedAt: "2026-12-13T18:00:00Z",
				accountLinking: false,
				connectionMethod: "token",
				entities: [
					{
						name: "Kitchen lights",
						value: "on",
						group: "Lights",
						camera: null,
						native: false,
					},
					{
						name: "Hallway",
						value: "unavailable",
						group: "Lights",
						camera: null,
						native: false,
					},
				],
			},
		}),
	);
	// Act
	await page.reload();
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByText("Sync failed · data may be stale"),
		"The stale warning should stay visible",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.getByRole("button", { name: "Try again" }),
		"The stale banner should offer Try again",
	).toBeVisible();
	await expect(
		devices.getByRole("link", { name: "Open Settings" }),
		"The stale banner should offer Open Settings",
	).toBeVisible();
	await expect(
		devices.getByText("Kitchen lights"),
		"The last good states should stay visible",
	).toBeVisible();
	await expect(
		devices.locator("[data-unavailable]"),
		"Unavailable entities should stay dashed while stale",
	).toHaveCount(1);
	await request.delete(connection);
});

for (const viewport of VIEWPORTS) {
	test(`Devices fits ${viewport.name} without horizontal overflow`, async ({
		page,
		request,
	}) => {
		// Arrange
		await linkSample(request);
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#devices");
		await expect(
			page.getByRole("heading", { level: 1, name: "Devices" }),
			"Devices should load before the overflow check",
		).toBeVisible({ timeout: 3000 });
		// Assert
		await expectNoHorizontalOverflow(page, `Devices at ${viewport.name}`);
	});
}

test("phone Devices keeps a readable single-column layout", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.locator("[data-entity-card]").first(),
		"Phone Devices should show entity cards before measuring columns",
	).toBeVisible({ timeout: 3000 });
	// Act
	const columns = await devices
		.locator("[data-entity-grid]")
		.evaluate((grid) => {
			return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
		});
	const cardBox = await devices
		.locator("[data-entity-card]")
		.first()
		.boundingBox();
	const nameLines = await devices
		.locator("[data-entity-card]")
		.first()
		.evaluate((card) => {
			const title = card.querySelector("strong");
			return title ? title.getClientRects().length : 0;
		});
	// Assert
	expect(columns, "Phone Devices should stack entity cards in one column").toBe(
		1,
	);
	expect(
		cardBox?.width ?? 0,
		"Phone entity cards should stay wide enough to read comfortably",
	).toBeGreaterThanOrEqual(280);
	expect(
		nameLines,
		"Phone entity names should not wrap into stacked fragments",
	).toBeLessThanOrEqual(2);
	await expectNoHorizontalOverflow(page, "Phone Devices");
});

for (const mode of ["light", "dark"] as const) {
	test(`Devices passes axe in ${mode} mode`, async ({ page, request }) => {
		// Arrange
		await linkSample(request);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#devices");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Devices scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1, name: "Devices" }),
			"Devices should finish rendering before the axe scan",
		).toBeVisible({ timeout: 3000 });
		await expect(
			page.getByText("Kitchen lights"),
			"Synthetic device states should finish loading before the axe scan",
		).toBeVisible();
		const devices = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(
			devices.violations,
			`Devices should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}

test("Devices interactive controls meet the 44 pixel touch target", async ({
	page,
	request,
}) => {
	// Arrange
	await linkSample(request);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByText("Kitchen lights"),
		"Devices should finish loading before measuring touch targets",
	).toBeVisible({ timeout: 3000 });
	// Act
	const controls = devices.locator(
		"button, a, input, select, summary, [role='button']",
	);
	const count = await controls.count();
	// Assert
	expect(count, "Devices should expose interactive controls").toBeGreaterThan(
		0,
	);
	for (let index = 0; index < count; index += 1) {
		const control = controls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.textContent()) ||
			`devices control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
});
