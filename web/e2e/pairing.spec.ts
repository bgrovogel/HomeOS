import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** A Local hub that refuses the browser until it pairs, as the API does. */
async function pairedHub(page: Page, paired: boolean) {
	const state = {
		paired,
		devices: [
			{
				id: "11111111-1111-1111-1111-111111111111",
				name: "Kitchen Pi",
				paired: "2028-02-29T12:00:00+00:00",
				lastSeen: "2028-02-29T12:00:00+00:00",
				current: true,
			},
			{
				id: "22222222-2222-2222-2222-222222222222",
				name: "Old phone",
				paired: "2028-02-29T12:00:00+00:00",
				lastSeen: "2028-02-29T12:00:00+00:00",
				current: false,
			},
		],
	};
	await page.route("**/api/v1/capabilities", (route) =>
		state.paired
			? route.fulfill({ json: { profile: "Local", calendar: true } })
			: route.fulfill({ status: 401, json: { status: 401 } }),
	);
	await page.route("**/api/v1/pairing", (route) => {
		if (route.request().postDataJSON().code !== "12345678")
			return route.fulfill({ status: 401, json: { status: 401 } });
		state.paired = true;
		return route.fulfill({ status: 204 });
	});
	await page.route("**/api/v1/pairing/devices", (route) =>
		route.fulfill({ json: state.devices }),
	);
	await page.route("**/api/v1/pairing/codes", (route) =>
		route.fulfill({ json: { code: "87654321" } }),
	);
	await page.route("**/api/v1/pairing/devices/*", (route) => {
		const id = route.request().url().split("/").at(-1);
		if (state.devices.some((device) => device.id === id && device.current))
			state.paired = false;
		state.devices = state.devices.filter((device) => device.id !== id);
		return route.fulfill({ status: 204 });
	});
	return state;
}

const heading = (page: Page) =>
	page.getByRole("heading", { name: "Pair this device" });

test("an unpaired browser sees only the pairing screen until its code works", async ({
	page,
}) => {
	// Arrange
	await pairedHub(page, false);
	await page.goto("/");
	await expect(
		heading(page),
		"An unpaired browser is asked to pair",
	).toBeVisible();
	await expect(
		page.getByRole("navigation"),
		"No household screens are offered",
	).toHaveCount(0);

	// Act and assert
	await page.getByLabel("Pairing code").fill("00000000");
	await page.getByLabel("Device name").fill("Phone");
	await page.getByRole("button", { name: "Pair" }).click();
	await expect(page.getByRole("alert"), "A bad code is explained").toHaveText(
		"That code did not work. Get a new one from a paired screen or the hub.",
	);
	const scan = await new AxeBuilder({ page }).analyze();
	expect(scan.violations, "The pairing screen is accessible").toEqual([]);

	await page.getByLabel("Pairing code").fill("12345678");
	await page.getByRole("button", { name: "Pair" }).click();
	await expect(
		page.getByRole("heading", { name: "Today", exact: true }),
		"A good code opens the dashboard",
	).toBeVisible();
});

test("Settings adds and removes devices", async ({ page }) => {
	// Arrange
	await pairedHub(page, true);
	await page.goto("/#settings/access");
	const section = page.getByRole("region", { name: "Devices with access" });
	await expect(
		section.getByText("Old phone"),
		"Devices are listed",
	).toBeVisible();

	// Act and assert
	await section.getByRole("button", { name: "Add a device" }).click();
	await expect(
		section.getByText("87654321"),
		"The code is shown",
	).toBeVisible();
	const scan = await new AxeBuilder({ page })
		.include("homeos-devices-with-access")
		.analyze();
	expect(scan.violations, "The device list is accessible").toEqual([]);
	await section.getByRole("button", { name: "Remove Old phone" }).click();
	await expect(
		section.getByText("Old phone"),
		"It leaves the list",
	).toHaveCount(0);

	await section.getByRole("button", { name: "Remove Kitchen Pi" }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog, "Removing this screen asks first").toContainText(
		"Remove this screen? You will need a new code to use it again.",
	);
	await dialog.getByRole("button", { name: "Remove this screen" }).click();
	await expect(
		heading(page),
		"Removing this screen returns it to pairing",
	).toBeVisible();
});

test("a screen removed elsewhere returns to pairing on its next check", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const hub = await pairedHub(page, true);
	await page.goto("/");
	await expect(
		page.getByRole("heading", { name: "Today", exact: true }),
		"The paired screen opens",
	).toBeVisible();

	// Act
	hub.paired = false;
	await page.clock.fastForward(11_000);

	// Assert
	await expect(heading(page), "Pairing is asked again").toBeVisible();
});
