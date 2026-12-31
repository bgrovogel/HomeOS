import { routes } from "../src/shared/shell/dashboard-routes";
import { expect, test } from "./fixtures";

test("Quick add only offers destinations available on this host", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Cloud", calendar: false } }),
	);
	await page.goto("/#calendar");

	// Act
	await page.getByRole("button", { name: "Add", exact: true }).click();

	// Assert
	await expect(
		page,
		"An unavailable destination falls back to Overview",
	).toHaveTitle("Overview · HomeOS");
	const menu = page.getByRole("dialog", { name: "Quick add" });
	await expect(
		menu.getByRole("link"),
		"Only scene navigation is available",
	).toHaveText(["Run a scene"]);
});

test("Back closes shell dialogs and focuses the previous destination", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#overview");
	const tabs = page.getByRole("navigation", { name: "Dashboard tabs" });
	const more = tabs.getByRole("button", { name: "More", exact: true });
	await more.click();
	await page
		.getByRole("dialog", { name: "More" })
		.getByRole("link", { name: "Settings", exact: true })
		.click();
	const main = page.getByRole("main");
	await expect(main, "Enter Settings before going back").toHaveAttribute(
		"data-route",
		"settings",
	);
	await page.getByRole("button", { name: "Add", exact: true }).click();
	const menu = page.getByRole("dialog", { name: "Quick add" });
	await expect(menu, "Start with the shell dialog open").toBeVisible();

	// Act
	await page.goBack();

	// Assert
	await expect(menu, "Back must uncover the prior screen").toBeHidden({
		timeout: 2500,
	});
	await expect(
		main,
		"Keyboard focus returns to the current landmark",
	).toBeFocused();
	await expect(
		main,
		"The restored landmark announces the page name",
	).toHaveAccessibleName("Overview");
	await page.goForward();
	await expect(main, "Forward restores Settings").toHaveAccessibleName(
		"Settings",
	);
	await expect(
		more,
		"More marks a destination outside the four phone tabs",
	).toHaveAttribute("aria-current", "true");
	await more.click();
	await expect(
		page.getByRole("dialog", { name: "More" }).locator('[aria-current="page"]'),
		"The menu marks the exact active route",
	).toHaveText("Settings");
	await page.keyboard.press("Escape");
	await expect(
		more,
		"Escape should give focus back to the opener",
	).toBeFocused();
});

test("a Settings deep link has a named parent and a safe way home", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 720 });
	await page.goto("/#settings/calendar");
	await expect(page, "Name the specific connection").toHaveTitle(
		"Connect a calendar · Settings · HomeOS",
	);
	const main = page.getByRole("main");
	const parent = main.getByRole("link", {
		name: "Back to Settings",
		exact: true,
	});

	// Act
	await expect(
		parent,
		"A deep link identifies the Settings parent",
	).toBeVisible({ timeout: 2500 });
	await parent.press("Enter");

	// Assert
	await expect(page, "Return to the Settings root").toHaveURL(/#settings$/);
	await expect(main, "Section changes announce the destination").toBeFocused();
	await main
		.getByRole("link", { name: "Back to Overview", exact: true })
		.press("Enter");
	await expect(
		page,
		"Home stays within this app even without prior history",
	).toHaveURL(/#overview$/);
});

test("phone display settings close the account overlay even from Settings", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#settings");
	await page.getByRole("button", { name: "This display", exact: true }).click();
	const display = page.getByRole("dialog", {
		name: "This display",
		exact: true,
	});
	// Act
	// Older panel browsers expose close() without requestClose().
	await display.evaluate((dialog) => {
		Object.defineProperty(dialog, "requestClose", { value: undefined });
	});
	await display.getByRole("link", { name: "Appearance settings" }).click();
	// Assert
	await expect(
		display,
		"A same-page link should close the display menu",
	).toBeHidden({ timeout: 2500 });
	await expect(
		page.getByRole("main"),
		"Return to Settings content",
	).toBeFocused();
});

test("the 3D house and all other destinations have a name and a return path", async ({
	page,
}) => {
	// Arrange
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1600, height: 1000 });
	const main = page.getByRole("main");
	const nav = page.getByRole("navigation", { name: "Dashboard", exact: true });
	await page.goto("/#overview");
	for (const route of routes) {
		// Act
		await page.goto(`/#${route.id}`);
		await expect(main, "Load the requested destination").toHaveAttribute(
			"data-route",
			route.id,
		);
		// Assert
		await expect(
			main.getByRole("heading", { level: 1 }),
			"Every route has one primary heading",
		).toHaveCount(1);
		await expect(
			main,
			`Give ${route.label} a named landmark`,
		).toHaveAccessibleName(route.label, { timeout: 2500 });
		await expect(page, `Identify ${route.label} in the browser`).toHaveTitle(
			`${route.label} · HomeOS`,
		);
		await expect(
			nav.locator('[aria-current="page"]'),
			"Mark one current page",
		).toHaveText(route.label);
		const back = main.getByRole("link", {
			name: "Back to Overview",
			exact: true,
		});
		await expect(back, "Secondary pages always lead home").toHaveCount(
			route.id === "overview" ? 0 : 1,
		);
	}
});
