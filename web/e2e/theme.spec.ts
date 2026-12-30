import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const LIGHT_BACKGROUND = "rgb(245, 244, 250)";
const DARK_BACKGROUND = "rgb(14, 13, 20)";

test("restores system defaults after removing display overrides", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({
		contrast: "no-preference",
		reducedMotion: "no-preference",
	});
	await page.goto("/");
	await page.locator("summary").filter({ hasText: "Display settings" }).click();
	const contrast = page.getByLabel("Contrast", { exact: true });
	const motion = page.getByLabel("Motion", { exact: true });
	await contrast.press("End");
	await motion.press("End");
	await expect(contrast, "Keyboard can enable high contrast").toHaveValue(
		"more",
	);
	await expect(motion, "Keyboard can enable reduced motion").toHaveValue(
		"reduce",
	);

	// Act
	await contrast.press("Home");
	await motion.press("Home");
	await page.reload();

	// Assert
	await expect(
		page.getByRole("heading", { level: 1 }),
		"Wait for the saved display preferences",
	).toBeVisible();
	await expect(
		page.locator("html"),
		"Clear the contrast override after reload",
	).not.toHaveAttribute("data-high-contrast");
	await expect(
		page.locator("html"),
		"Clear the motion override after reload",
	).not.toHaveAttribute("data-reduce-motion");
});

test("applies saved accessibility options before the application bundle", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({
		contrast: "no-preference",
		reducedMotion: "no-preference",
	});
	await page.goto("/#settings");
	await page.locator("summary").filter({ hasText: "Display settings" }).click();
	await page.getByLabel("Contrast", { exact: true }).selectOption("more");
	await page.getByLabel("Motion", { exact: true }).selectOption("reduce");
	await page.route(/\/main[^/]*\.js(?:\?.*)?$/, (route) => route.abort());

	// Act
	await page.reload({ waitUntil: "domcontentloaded" });

	// Assert
	const root = page.locator("html");
	await expect(root, "Apply contrast before Angular starts").toHaveAttribute(
		"data-high-contrast",
		"",
	);
	await expect(
		root,
		"Apply motion preference before Angular starts",
	).toHaveAttribute("data-reduce-motion", "");
});

for (const mode of ["light", "dark"] as const) {
	test(`display contrast and motion survive a ${mode} theme change and reload`, async ({
		page,
	}) => {
		// Arrange
		await page.emulateMedia({
			contrast: "no-preference",
			reducedMotion: "no-preference",
		});
		await page.goto("/#settings");
		const settings = page
			.locator("summary")
			.filter({ hasText: "Display settings" });
		await settings.click();
		const contrast = page.getByLabel("Contrast", { exact: true });
		const motion = page.getByLabel("Motion", { exact: true });
		const root = page.locator("html");

		// Act
		await contrast.selectOption("more");
		await motion.selectOption("reduce");
		await page.getByLabel("Theme", { exact: true }).selectOption(mode);
		await page.reload();
		await settings.click();

		// Assert
		await expect(
			contrast,
			"Restore the display's contrast preference",
		).toHaveValue("more");
		await expect(motion, "Restore the display's motion preference").toHaveValue(
			"reduce",
		);
		await expect(root, "Preserve the chosen colour scheme").toHaveAttribute(
			"data-theme",
			mode,
		);
		const tokens = await root.evaluate((element) => {
			const styles = getComputedStyle(element);
			return ["text", "text-muted", "border", "motion-base"].map((name) =>
				styles.getPropertyValue(`--hos-${name}`).trim(),
			);
		});
		expect(tokens[1], "Muted text uses the primary ink in high contrast").toBe(
			tokens[0],
		);
		expect(tokens[2], "Control outlines should have strong contrast").toBe(
			tokens[0],
		);
		expect(tokens[3], "Reduce motion should remove the normal delay").toBe(
			"0ms",
		);
		const result = await new AxeBuilder({ page }).analyze();
		expect(
			result.violations,
			`Display settings should pass axe with high contrast in ${mode} mode`,
		).toEqual([]);
	});
}

test("system contrast and motion track live device changes with a fixed theme", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({
		colorScheme: "dark",
		contrast: "no-preference",
		reducedMotion: "no-preference",
	});
	await page.goto("/");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByLabel("Theme", { exact: true }).selectOption("light");
	const root = page.locator("html");

	// Act
	await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });

	// Assert
	await expect(
		root,
		"Respect the OS contrast setting even in explicit light mode",
	).toHaveAttribute("data-high-contrast", "", { timeout: 3000 });
	await expect(root, "Apply the OS motion preference").toHaveAttribute(
		"data-reduce-motion",
		"",
	);
	await page.emulateMedia({
		contrast: "no-preference",
		reducedMotion: "no-preference",
	});
	await expect(
		root,
		"Release system contrast when the OS does",
	).not.toHaveAttribute("data-high-contrast");
	await expect(
		root,
		"Release system motion when the OS does",
	).not.toHaveAttribute("data-reduce-motion");
});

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
	await page.getByLabel("Contrast", { exact: true }).selectOption("more");
	await page.getByLabel("Motion", { exact: true }).selectOption("reduce");
	// Assert
	await expect(
		page.locator("html"),
		"Session contrast works when storage is blocked",
	).toHaveAttribute("data-high-contrast", "");
	await expect(
		page.locator("html"),
		"Session motion works when storage is blocked",
	).toHaveAttribute("data-reduce-motion", "");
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
