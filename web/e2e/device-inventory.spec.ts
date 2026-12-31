import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const snapshot = {
	status: "updated",
	connectionMethod: "account",
	updatedAt: "2026-11-22T13:10:00Z",
	accountLinking: true,
	entities: [
		{
			id: "front",
			name: "Door",
			value: "idle",
			group: "Cameras",
			camera: true,
			native: true,
		},
		{
			id: "side",
			name: "Drive",
			value: " Unavailable ",
			group: "Cameras",
			camera: true,
			native: false,
		},
		{
			id: "reading",
			name: "Reading lamp",
			value: "off",
			group: "Lights",
			camera: false,
			native: false,
		},
	],
};

test("Settings shows reported states and opens Devices filtered to just the unavailable ones", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({ json: snapshot }),
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#settings/home-assistant");
	const card = page.getByRole("region", { name: "Home Assistant" });

	// Act
	await card.getByText("States by category", { exact: true }).click();
	await expect(
		card.getByText("3 states"),
		"Settings totals all reported states",
	).toBeVisible();
	await expect(
		card.getByText("1 unavailable"),
		"The summary includes problems",
	).toBeVisible();
	await expect(
		card.getByText("Cameras"),
		"Camera states are grouped together",
	).toBeVisible();
	await expect(
		card.getByText("Cameras").locator(".."),
		"Both camera states count",
	).toContainText("2");
	const audit = await new AxeBuilder({ page })
		.include("homeos-home-assistant")
		.analyze();
	await expect(
		audit.violations,
		"Expanded inventory meets automated accessibility checks",
	).toEqual([]);
	await card.getByRole("button", { name: "Review unavailable" }).click();

	// Assert
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByRole("button", { name: "Unavailable", exact: true }),
		"The unavailable chip is active",
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		devices.locator("[data-entity-card]"),
		"Only the missing camera is listed",
	).toHaveCount(1);
	await expect(
		devices.locator("[data-unavailable]"),
		"The unavailable state belongs to Drive",
	).toContainText("Drive");
	await page.goto("/#overview");
	await page.goto("/#devices");
	await expect(
		devices.locator("[data-entity-card]"),
		"Normal navigation starts unfiltered",
	).toHaveCount(3);
});

test("a stale inventory is labeled until automatic polling replaces it", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	let response: unknown = { ...snapshot, status: "stale" };
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({ json: response }),
	);
	await page.goto("/#settings/home-assistant");
	const card = page.getByRole("region", { name: "Home Assistant" });

	// Act
	await expect(
		card.getByText("Last known states"),
		"Cached readings are labeled",
	).toBeVisible();
	await expect(
		card.getByText("3 states"),
		"Cached totals are retained",
	).toBeVisible();
	response = { ...snapshot, entities: [] };
	await expect(
		card.getByRole("button", { name: "Retry status check" }),
		"Only Home Assistant can refresh stale readings",
	).toHaveCount(0);
	await page.clock.fastForward(10100);

	// Assert
	await expect(
		card.getByText("No states reported yet."),
		"A successful empty response is distinct from a failed check",
	).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Review unavailable" }),
		"Old counts and actions disappear",
	).toHaveCount(0);
	await expect(
		card.getByRole("button", { name: "Retry status check" }),
		"Recovery clears the retry action",
	).toHaveCount(0);
});

test("an unreadable connection and a disconnected one never expose inventory shortcuts", async ({
	page,
}) => {
	// Arrange
	let status = "relink";
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({ json: { ...snapshot, status } }),
	);
	const card = page.getByRole("region", { name: "Home Assistant" });

	// Act
	await page.goto("/#settings/home-assistant");
	await expect(
		card.getByText("Connect Home Assistant again"),
		"The saved connection needs repair",
	).toBeVisible();
	await expect(
		card.getByText("States by category"),
		"A failed relink cannot report a healthy inventory",
	).toHaveCount(0);
	status = "disconnected";
	await page.reload();

	// Assert
	await expect(
		card.getByText("Disconnected", { exact: true }),
		"Disconnection replaces the previous status",
	).toBeVisible();
	await expect(
		card.getByRole("button", { name: "View all states" }),
		"No inventory shortcut remains",
	).toHaveCount(0);
});

test("Settings recovers from an initial HomeOS outage without inventing a cached inventory", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) => route.abort());
	await page.goto("/#settings/home-assistant");
	const card = page.getByRole("region", { name: "Home Assistant" });

	// Act
	await expect(
		card.getByText("Status unavailable"),
		"A failed first check leaves the loading state",
	).toBeVisible();
	await expect(
		card.getByText("Last known states"),
		"There are no cached states",
	).toHaveCount(0);
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({ json: snapshot }),
	);
	await card.getByRole("button", { name: "Retry status check" }).click();

	// Assert
	await expect(
		card.getByText("3 states"),
		"A successful status retry restores the inventory",
	).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Retry status check" }),
		"The recovered page drops the retry action",
	).toHaveCount(0);
});
