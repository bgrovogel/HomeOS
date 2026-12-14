import { expect, test } from "./fixtures";

test("the overview leads to calendar setup inside Settings", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");

	// Act
	await page.getByRole("link", { name: "Set up HomeOS" }).click();
	await page.getByRole("link", { name: "Connect a calendar" }).click();

	// Assert
	await expect(
		page.getByRole("heading", { name: "Settings", level: 1 }),
		"Connection setup should stay in HomeOS Settings",
	).toBeVisible();
	await expect(
		page.getByRole("combobox", { name: "Provider", exact: true }),
		"Starting calendar setup should reveal the provider form",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Link sample calendar" }),
		"The Development preview should offer a sample connection",
	).toBeVisible();

	await page
		.getByRole("combobox", { name: "Provider", exact: true })
		.selectOption("Apple");
	await page
		.getByRole("region", { name: "Calendar connections" })
		.getByLabel("Calendar owner")
		.fill("Setup fixture");
	await page.getByRole("button", { name: "Link sample calendar" }).click();
	const remove = page.getByRole("button", {
		name: "Remove Apple for Setup fixture",
	});
	await expect(
		remove,
		"The new connection should appear in Settings",
	).toBeVisible();
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	const owner = page
		.getByRole("region", { name: "Family calendar" })
		.getByLabel("Profile");
	await expect(
		owner.getByRole("option", { name: "Setup fixture" }),
		"The Calendar owner filter should refresh without reloading the page",
	).toHaveCount(1);
	await navigation.getByRole("link", { name: "Settings", exact: true }).click();
	await page.getByRole("link", { name: "Connect a calendar" }).click();
	page.once("dialog", (confirmation) => confirmation.accept());
	await remove.click();
	await expect(
		remove,
		"A disconnected calendar should leave the list",
	).toBeHidden();
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	await expect(
		owner.getByRole("option", { name: "Setup fixture" }),
		"Removing the connection should refresh the Calendar without a reload",
	).toHaveCount(0);
});

test("the Local settings explain how to connect Home Assistant", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Local", calendar: true, owners: [] } }),
	);
	await page.setViewportSize({ width: 320, height: 720 });

	// Act
	await page.goto("/#settings/home-assistant");
	await page
		.getByText("How to connect Home Assistant", { exact: true })
		.click();

	// Assert
	await expect(
		page.getByRole("link", { name: "Home Assistant help with access tokens" }),
		"Setup help should link to the official provider instructions",
	).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > innerWidth,
	);
	expect(overflow, "The setup screen should fit a narrow phone").toBe(false);
});

test("dashboard controls stay available without crowding the header", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");

	// Act
	const customize = page.getByText("Panel order", { exact: true });
	await expect(
		page.getByRole("button", { name: "Calendar first" }),
		"Panel reordering should start collapsed",
	).toBeHidden();
	await customize.click();

	// Assert
	await expect(
		page.getByRole("button", { name: "Calendar first" }),
		"Expanding Panel order should reveal the existing layout controls",
	).toBeVisible();
});

test("local camera viewer pairing stays in Settings", async ({ page }) => {
	// Arrange
	let paired = false;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/session", (route) => {
		const method = route.request().method();
		if (method === "POST") paired = true;
		if (method === "DELETE") paired = false;
		return route.fulfill({ status: method === "DELETE" || paired ? 204 : 401 });
	});
	await page.goto("/#settings/home-assistant");
	const panel = page.getByRole("region", { name: "Camera pilot access" });

	// Act
	await panel.getByLabel("One-time code").fill("0123456789abcdef".repeat(3));
	await panel.getByRole("button", { name: "Pair this browser" }).click();

	// Assert
	await expect(
		panel.getByRole("status"),
		"Pairing should be confirmed in Settings",
	).toHaveText("This browser is paired.");
	await page.reload();
	await expect(
		panel.getByRole("status"),
		"A reload should preserve the active browser session",
	).toHaveText("This browser is paired.");
	await panel.getByRole("button", { name: "Remove camera access" }).click();
	await expect(
		panel.getByRole("status"),
		"Revoking should return the browser to its unpaired state",
	).toHaveText("This browser is unpaired.");
});
