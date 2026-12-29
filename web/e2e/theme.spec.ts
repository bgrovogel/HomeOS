import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const LIGHT_BACKGROUND = "rgb(245, 244, 250)";
const DARK_BACKGROUND = "rgb(14, 13, 20)";

test("follows the OS colour mode when no preference is saved", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({ colorScheme: "dark" });
	// Act
	await page.goto("/");
	await page.getByText("Display settings", { exact: true }).click();
	// Assert
	await expect(
		page.getByLabel("Theme", { exact: true }),
		"A fresh display should follow the device setting",
	).toHaveValue("system");
	await expect(
		page.locator("html"),
		"The document should resolve a dark OS preference to dark",
	).toHaveAttribute("data-theme", "dark");
	expect(
		await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
		"The page background should use the Soft Violet dark canvas",
	).toBe(DARK_BACKGROUND);
});

test("keeps an explicit light mode after reload without flashing the OS mode", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByLabel("Theme", { exact: true }).selectOption("light");
	await expect(
		page.locator("html"),
		"Choosing light should apply the light mode before reload",
	).toHaveAttribute("data-theme", "light");
	await page.route(/\/main[^/]*\.js(?:\?.*)?$/, async (route) => {
		await new Promise((resolve) => {
			setTimeout(resolve, 1500);
		});
		await route.continue();
	});
	// Act
	const loaded = page.goto("/", { waitUntil: "domcontentloaded" });
	await page.waitForFunction(
		() => document.documentElement.getAttribute("data-theme") === "light",
	);
	const background = await page.evaluate(
		() => getComputedStyle(document.body).backgroundColor,
	);
	await loaded;
	// Assert
	expect(
		background,
		"Reload should paint the saved light canvas before the app bundle runs",
	).toBe(LIGHT_BACKGROUND);
	await expect(
		page.locator("html"),
		"The saved light mode should remain after the app starts",
	).toHaveAttribute("data-theme", "light");
});

test("ignores a resolved theme cache stamped with a previous local date", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({ colorScheme: "light" });
	await page.addInitScript(() => {
		localStorage.setItem(
			"homeos.appearance.v1",
			JSON.stringify({ schemaVersion: 1, mode: "system" }),
		);
		localStorage.setItem(
			"homeos.theme.resolved.v1",
			JSON.stringify({
				schemaVersion: 1,
				date: "2020-01-01",
				mode: "dark",
				tokens: { "--hos-bg": "#0e0d14" },
			}),
		);
	});
	// Act
	await page.goto("/", { waitUntil: "domcontentloaded" });
	const background = await page.evaluate(
		() => getComputedStyle(document.body).backgroundColor,
	);
	// Assert
	expect(
		background,
		"A stale cache should not force yesterday's dark canvas over a light OS",
	).toBe(LIGHT_BACKGROUND);
});

test("applies a light theme for the session when browser storage is blocked", async ({
	page,
}) => {
	// Arrange
	await page.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			get() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
		});
	});
	await page.goto("/");
	// Act
	await page
		.locator("summary")
		.filter({ hasText: "Display settings" })
		.press("Enter");
	await page.getByLabel("Theme", { exact: true }).selectOption("light");
	// Assert
	await expect(
		page.locator("main"),
		"Light theme should apply for the current session with storage blocked",
	).toHaveAttribute("data-theme", "light");
	await expect(
		page.getByText("Display settings apply until reload."),
		"The preview should tell the household that settings are temporary",
	).toBeVisible();
});

for (const mode of ["light", "dark"] as const) {
	test(`overview stays accessible in ${mode} mode`, async ({ page }) => {
		// Arrange
		await page.setViewportSize({ width: 375, height: 740 });
		await page.addInitScript((value) => {
			localStorage.setItem(
				"homeos.appearance.v1",
				JSON.stringify({ schemaVersion: 1, mode: value }),
			);
		}, mode);
		// Act
		await page.goto("/");
		// Assert
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1 }),
			"The overview should render before its scan",
		).toBeVisible();
		const result = await new AxeBuilder({ page }).analyze();
		expect(
			result.violations,
			`The overview should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}
